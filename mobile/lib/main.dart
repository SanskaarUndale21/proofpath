// HireUp for Android: a native shell around the live HireUp site, so the app is the website
// (AI video interview with camera, avatar, mic and proctoring, feed, leaderboards, resume upload, technical round).
import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:url_launcher/url_launcher.dart';

const String kSite = String.fromEnvironment('SITE', defaultValue: 'https://proofpath-puce.vercel.app');
const Color kBg = Color(0xFF0A0A0B);
const Color kMark = Color(0xFFD97757);
const MethodChannel _native = MethodChannel('hireup/native');

// Hosts that stay inside the app. Everything else (WhatsApp, mail, other sites) opens outside.
bool isInternalHost(String host) {
  final site = Uri.parse(kSite).host;
  return host == site || host.endsWith('.supabase.co') || host == 'localhost';
}

// Runs before the site's own scripts on every page.
// 1. Android WebView cannot share the screen: hide getDisplayMedia so the technical round shows its own
//    "this device cannot share its screen" fallback instead of a broken button.
// 2. Blob and data downloads (credential PDF, exports) are read here and handed to the app to save.
// 3. window.print goes to the Android print dialog (save as PDF).
const String kBootJs = r'''
(function () {
  if (window.__hireupShell) return; window.__hireupShell = true;
  try { if (navigator.mediaDevices) { Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: undefined, configurable: true }); } } catch (e) {}
  try { if (window.MediaDevices && MediaDevices.prototype) { delete MediaDevices.prototype.getDisplayMedia; } } catch (e) {}
  function send(url, name) {
    fetch(url).then(function (r) { return r.blob(); }).then(function (b) {
      var fr = new FileReader();
      fr.onloadend = function () {
        var s = String(fr.result || ''); var i = s.indexOf(',');
        window.flutter_inappwebview.callHandler('saveFile', name || 'hireup-file', b.type || 'application/octet-stream', s.slice(i + 1));
      };
      fr.readAsDataURL(b);
    }).catch(function () {});
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if ((h.indexOf('blob:') === 0 || h.indexOf('data:') === 0) && (a.hasAttribute('download') || h.indexOf('blob:') === 0)) {
      e.preventDefault(); e.stopPropagation(); send(a.href, a.getAttribute('download'));
    }
  }, true);
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var h = this.href || '';
    if ((h.indexOf('blob:') === 0 || h.indexOf('data:') === 0)) { send(h, this.getAttribute('download')); return; }
    return click.apply(this, arguments);
  };
  window.print = function () { window.flutter_inappwebview.callHandler('print'); };
})();
''';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: kBg,
    statusBarIconBrightness: Brightness.light,
    statusBarBrightness: Brightness.dark,
    systemNavigationBarColor: kBg,
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  SystemChrome.setPreferredOrientations(DeviceOrientation.values);
  if (Platform.isAndroid) {
    InAppWebViewController.setWebContentsDebuggingEnabled(false);
  }
  runApp(const HireUpApp());
}

class HireUpApp extends StatelessWidget {
  const HireUpApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'HireUp',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: kBg,
        colorScheme: const ColorScheme.dark(primary: kMark, surface: kBg),
      ),
      home: const Shell(),
    );
  }
}

class Shell extends StatefulWidget {
  const Shell({super.key});

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  InAppWebViewController? _web;
  PullToRefreshController? _pull;
  double _progress = 0;
  bool _offline = false;
  bool _firstLoad = true;

  final _settings = InAppWebViewSettings(
    javaScriptEnabled: true,
    domStorageEnabled: true,
    databaseEnabled: true,
    mediaPlaybackRequiresUserGesture: false,
    allowsInlineMediaPlayback: true,
    javaScriptCanOpenWindowsAutomatically: true,
    supportMultipleWindows: true,
    useShouldOverrideUrlLoading: true,
    useOnDownloadStart: true,
    allowFileAccess: true,
    allowContentAccess: true,
    thirdPartyCookiesEnabled: true,
    mixedContentMode: MixedContentMode.MIXED_CONTENT_COMPATIBILITY_MODE,
    iframeAllowFullscreen: true,
    iframeAllow: 'camera; microphone; autoplay; fullscreen; display-capture; clipboard-write',
    transparentBackground: false,
    supportZoom: false,
    builtInZoomControls: false,
    displayZoomControls: false,
    useWideViewPort: true,
    loadWithOverviewMode: true,
    cacheMode: CacheMode.LOAD_DEFAULT,
    applicationNameForUserAgent: 'HireUpAndroid/2.0',
    hardwareAcceleration: true,
  );

  @override
  void initState() {
    super.initState();
    _pull = PullToRefreshController(
      settings: PullToRefreshSettings(color: kMark, backgroundColor: const Color(0xFF1A1A1C)),
      onRefresh: () async {
        if (_offline) {
          _retry();
        } else {
          await _web?.reload();
        }
      },
    );
  }

  Future<void> _retry() async {
    setState(() => _offline = false);
    final url = await _web?.getUrl();
    final target = (url == null || url.toString().startsWith('about:')) ? WebUri('$kSite/') : url;
    await _web?.loadUrl(urlRequest: URLRequest(url: target));
  }

  Future<bool> _openOutside(Uri uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }

  void _toast(String msg, {SnackBarAction? action}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(msg), action: action, behavior: SnackBarBehavior.floating));
  }

  Future<void> _saveBytes(String name, String mime, String b64) async {
    try {
      final bytes = base64Decode(b64);
      final uri = await _native.invokeMethod<String>('saveBytes', {'name': name, 'mime': mime, 'bytes': bytes});
      _toast('Saved to Downloads: $name',
          action: uri == null
              ? null
              : SnackBarAction(label: 'Open', onPressed: () => _native.invokeMethod('open', {'uri': uri, 'mime': mime})));
    } catch (_) {
      _toast('Could not save $name');
    }
  }

  Future<void> _download(DownloadStartRequest req) async {
    final url = req.url.toString();
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      await _web?.evaluateJavascript(source: '''
        fetch(${jsonEncode(url)}).then(r => r.blob()).then(b => { const fr = new FileReader();
          fr.onloadend = () => { const s = String(fr.result); window.flutter_inappwebview.callHandler('saveFile',
            ${jsonEncode(req.suggestedFilename ?? 'hireup-file')}, b.type || ${jsonEncode(req.mimeType ?? 'application/octet-stream')}, s.slice(s.indexOf(',') + 1)); };
          fr.readAsDataURL(b); });''');
      return;
    }
    try {
      final cookies = await CookieManager.instance().getCookies(url: req.url);
      final cookie = cookies.map((c) => '${c.name}=${c.value}').join('; ');
      await _native.invokeMethod('enqueue', {
        'url': url,
        'name': req.suggestedFilename ?? Uri.parse(url).pathSegments.lastWhere((s) => s.isNotEmpty, orElse: () => 'hireup-file'),
        'mime': req.mimeType ?? '',
        'ua': req.userAgent ?? '',
        'cookie': cookie,
        'disposition': req.contentDisposition ?? '',
      });
      _toast('Downloading. Check your notifications.');
    } catch (_) {
      await _openOutside(Uri.parse(url));
    }
  }

  Future<PermissionResponse> _permissions(PermissionRequest req) async {
    final want = <Permission>[];
    if (req.resources.contains(PermissionResourceType.CAMERA) ||
        req.resources.contains(PermissionResourceType.CAMERA_AND_MICROPHONE)) {
      want.add(Permission.camera);
    }
    if (req.resources.contains(PermissionResourceType.MICROPHONE) ||
        req.resources.contains(PermissionResourceType.CAMERA_AND_MICROPHONE)) {
      want.add(Permission.microphone);
    }
    if (want.isNotEmpty) {
      final res = await want.request();
      final denied = res.values.any((s) => !s.isGranted);
      if (denied) {
        final forever = res.values.any((s) => s.isPermanentlyDenied);
        _toast(forever ? 'Camera or microphone is blocked. Allow it in Settings.' : 'Camera and microphone are needed for the interview.',
            action: forever ? SnackBarAction(label: 'Settings', onPressed: openAppSettings) : null);
        return PermissionResponse(resources: [], action: PermissionResponseAction.DENY);
      }
    }
    return PermissionResponse(resources: req.resources, action: PermissionResponseAction.GRANT);
  }

  Future<void> _back() async {
    final web = _web;
    if (web != null && !_offline && await web.canGoBack()) {
      await web.goBack();
      return;
    }
    if (!mounted) return;
    final leave = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF161618),
        title: const Text('Exit HireUp?'),
        content: const Text('You stay signed in for next time.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Stay')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Exit')),
        ],
      ),
    );
    if (leave == true) SystemNavigator.pop();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: Scaffold(
        backgroundColor: kBg,
        body: SafeArea(
          child: Stack(children: [
            InAppWebView(
              initialUrlRequest: URLRequest(url: WebUri('$kSite/')),
              initialSettings: _settings,
              pullToRefreshController: _pull,
              initialUserScripts: UnmodifiableListView([
                UserScript(source: kBootJs, injectionTime: UserScriptInjectionTime.AT_DOCUMENT_START, forMainFrameOnly: true),
              ]),
              onWebViewCreated: (c) {
                _web = c;
                c.addJavaScriptHandler(handlerName: 'saveFile', callback: (a) {
                  if (a.length >= 3) _saveBytes('${a[0]}', '${a[1]}', '${a[2]}');
                  return true;
                });
                c.addJavaScriptHandler(handlerName: 'print', callback: (_) {
                  c.printCurrentPage();
                  return true;
                });
              },
              onPermissionRequest: (c, req) => _permissions(req),
              shouldOverrideUrlLoading: (c, action) async {
                final uri = action.request.url;
                if (uri == null) return NavigationActionPolicy.ALLOW;
                final scheme = uri.scheme.toLowerCase();
                if (scheme == 'about' || scheme == 'blob' || scheme == 'data' || scheme == 'javascript') {
                  return NavigationActionPolicy.ALLOW;
                }
                if (scheme == 'http' || scheme == 'https') {
                  if (!action.isForMainFrame || isInternalHost(uri.host)) return NavigationActionPolicy.ALLOW;
                }
                if (action.isForMainFrame || scheme != 'http' && scheme != 'https') {
                  await _openOutside(uri);
                  return NavigationActionPolicy.CANCEL;
                }
                return NavigationActionPolicy.ALLOW;
              },
              onCreateWindow: (c, req) async {
                final uri = req.request.url;
                if (uri == null) return false;
                if ((uri.scheme == 'http' || uri.scheme == 'https') && isInternalHost(uri.host)) {
                  await c.loadUrl(urlRequest: URLRequest(url: uri));
                } else {
                  await _openOutside(uri);
                }
                return false;
              },
              onDownloadStartRequest: (c, req) => _download(req),
              onProgressChanged: (c, p) {
                if (p == 100) _pull?.endRefreshing();
                setState(() => _progress = p / 100);
              },
              onLoadStop: (c, url) {
                _pull?.endRefreshing();
                if (_firstLoad) setState(() => _firstLoad = false);
              },
              onReceivedError: (c, req, err) {
                if (req.isForMainFrame != true) return;
                _pull?.endRefreshing();
                final offlineTypes = {
                  WebResourceErrorType.HOST_LOOKUP,
                  WebResourceErrorType.CANNOT_CONNECT_TO_HOST,
                  WebResourceErrorType.NOT_CONNECTED_TO_INTERNET,
                  WebResourceErrorType.TIMEOUT,
                  WebResourceErrorType.NETWORK_CONNECTION_LOST,
                  WebResourceErrorType.CONNECTION_ABORTED,
                  WebResourceErrorType.UNKNOWN,
                };
                if (offlineTypes.contains(err.type)) setState(() => _offline = true);
              },
              onEnterFullscreen: (c) => SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky),
              onExitFullscreen: (c) => SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge),
              onGeolocationPermissionsShowPrompt: (c, origin) async =>
                  GeolocationPermissionShowPromptResponse(origin: origin, allow: false, retain: false),
            ),
            if (_progress < 1 && !_offline)
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: LinearProgressIndicator(value: _progress, minHeight: 2.5, color: kMark, backgroundColor: Colors.transparent),
              ),
            if (_firstLoad && !_offline) const Positioned.fill(child: _Splash()),
            if (_offline) Positioned.fill(child: _Offline(onRetry: _retry)),
          ]),
        ),
      ),
    );
  }
}

class _Mark extends StatelessWidget {
  const _Mark();
  static const double size = 72;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: kMark, borderRadius: BorderRadius.circular(size * 0.22)),
      child: Icon(Icons.check_rounded, color: kBg, size: size * 0.66),
    );
  }
}

class _Splash extends StatelessWidget {
  const _Splash();

  @override
  Widget build(BuildContext context) {
    return const ColoredBox(
      color: kBg,
      child: Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          _Mark(),
          SizedBox(height: 18),
          Text('HireUp', style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: 0.2)),
        ]),
      ),
    );
  }
}

class _Offline extends StatelessWidget {
  const _Offline({required this.onRetry});
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: kBg,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.wifi_off_rounded, size: 56, color: kMark),
            const SizedBox(height: 20),
            const Text('You are offline', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            const Text(
              'HireUp needs the internet for interviews, the feed and your profile. Check your data or Wi-Fi and try again.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Color(0xFFA8A8AE), fontSize: 15, height: 1.4),
            ),
            const SizedBox(height: 26),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: kMark, foregroundColor: kBg, padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 14)),
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Retry', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            ),
          ]),
        ),
      ),
    );
  }
}
