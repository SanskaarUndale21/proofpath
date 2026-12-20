// Marker theme, same tokens as the web (frontend/src/app/marker.css): bone paper and black ink in light,
// near-black and bone ink in dark, ONE acid-lime highlighter for what is proven, selected or earned.
// Sharp corners, inked borders, hard offset shadows. System fonts only (no download, Indic scripts built in).
import 'package:material_ui/material_ui.dart';

class PP extends ThemeExtension<PP> {
  const PP({
    required this.bg,
    required this.surface,
    required this.surface2,
    required this.line,
    required this.line2,
    required this.text,
    required this.muted,
    required this.primary,
    required this.onPrimary,
    required this.mk,
    required this.onMk,
    required this.ok,
    required this.warn,
    required this.bad,
    required this.shadow,
  });

  /// bg = page paper, surface = card, primary = ink button (lime in dark), mk = highlighter.
  final Color bg, surface, surface2, line, line2, text, muted, primary, onPrimary, mk, onMk, ok, warn, bad, shadow;

  static const light = PP(
    bg: Color(0xFFEFEBE0),
    surface: Color(0xFFF9F6EE),
    surface2: Color(0xFFE6E1D2),
    line: Color(0xFFD5CFBC),
    line2: Color(0xFFB3AC97),
    text: Color(0xFF121211),
    muted: Color(0xFF4A4840),
    primary: Color(0xFF121211),
    onPrimary: Color(0xFFEFEBE0),
    mk: Color(0xFFD4FF3A),
    onMk: Color(0xFF121211),
    ok: Color(0xFF0B7A43),
    warn: Color(0xFF9A5300),
    bad: Color(0xFFC42B17),
    shadow: Color(0xFF121211),
  );

  static const dark = PP(
    bg: Color(0xFF0B0B0A),
    surface: Color(0xFF141413),
    surface2: Color(0xFF1D1D1B),
    line: Color(0xFF2B2B28),
    line2: Color(0xFF44443F),
    text: Color(0xFFF1EEE4),
    muted: Color(0xFFABA89C),
    primary: Color(0xFFD4FF3A),
    onPrimary: Color(0xFF0B0B0A),
    mk: Color(0xFFD4FF3A),
    onMk: Color(0xFF0B0B0A),
    ok: Color(0xFF6EE7A0),
    warn: Color(0xFFFFB43A),
    bad: Color(0xFFFF5A47),
    shadow: Color(0xFFD4FF3A),
  );

  static PP of(BuildContext c) => Theme.of(c).extension<PP>() ?? light;

  bool get isDark => bg.computeLuminance() < 0.2;

  /// Soft highlighter wash for selected rows and icon wells.
  Color get primarySoft => mk.withValues(alpha: isDark ? 0.16 : 0.45);

  /// Inked border colour (text colour), used on cards and buttons.
  Color get ink => text;

  List<BoxShadow> get hard => [BoxShadow(color: shadow, offset: const Offset(4, 4))];
  List<BoxShadow> get hardSm => [BoxShadow(color: shadow, offset: const Offset(3, 3))];

  @override
  PP copyWith({Color? bg, Color? surface, Color? text, Color? primary}) => PP(
        bg: bg ?? this.bg,
        surface: surface ?? this.surface,
        surface2: surface2,
        line: line,
        line2: line2,
        text: text ?? this.text,
        muted: muted,
        primary: primary ?? this.primary,
        onPrimary: onPrimary,
        mk: mk,
        onMk: onMk,
        ok: ok,
        warn: warn,
        bad: bad,
        shadow: shadow,
      );

  @override
  PP lerp(ThemeExtension<PP>? other, double t) => other is PP && t >= 0.5 ? other : this;
}

class R {
  static const hero = 6.0;
  static const card = 6.0;
  static const button = 6.0;
  static const tag = 3.0;
}

/// Heading face: heavy system sans with tight tracking, like Archivo on the web.
TextStyle heading(BuildContext c, double size, {FontWeight weight = FontWeight.w900, Color? color}) => TextStyle(
      fontSize: size,
      fontWeight: weight,
      height: 1.12,
      letterSpacing: size >= 22 ? -0.6 : -0.2,
      color: color ?? PP.of(c).text,
    );

ThemeData buildTheme(Brightness b) {
  final p = b == Brightness.dark ? PP.dark : PP.light;
  final scheme = ColorScheme(
    brightness: b,
    primary: p.primary,
    onPrimary: p.onPrimary,
    secondary: p.mk,
    onSecondary: p.onMk,
    error: p.bad,
    onError: Colors.white,
    surface: p.surface,
    onSurface: p.text,
    surfaceContainerLowest: p.surface,
    surfaceContainerLow: p.surface,
    surfaceContainer: p.surface2,
    surfaceContainerHigh: p.surface2,
    surfaceContainerHighest: p.surface2,
    onSurfaceVariant: p.muted,
    outline: p.text,
    outlineVariant: p.line,
  );
  final base = ThemeData(brightness: b, useMaterial3: true, colorScheme: scheme);
  final body = base.textTheme.apply(bodyColor: p.text, displayColor: p.text);
  final btnShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.button));
  const btnPad = EdgeInsets.symmetric(horizontal: 18, vertical: 14);
  const btnText = TextStyle(fontSize: 15, fontWeight: FontWeight.w800);
  final inkSide = BorderSide(color: p.text, width: 2);
  return base.copyWith(
    scaffoldBackgroundColor: p.bg,
    canvasColor: p.bg,
    textTheme: body,
    extensions: [p],
    dividerColor: p.line2,
    dividerTheme: DividerThemeData(color: p.line2, thickness: 1, space: 1),
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg,
      foregroundColor: p.text,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      shape: Border(bottom: BorderSide(color: p.text, width: 2)),
      titleTextStyle: TextStyle(fontSize: 19, fontWeight: FontWeight.w900, color: p.text, letterSpacing: -0.4),
    ),
    cardTheme: CardThemeData(
      color: p.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.card), side: BorderSide(color: p.text, width: 1.5)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: p.primary,
        foregroundColor: p.onPrimary,
        disabledBackgroundColor: p.surface2,
        disabledForegroundColor: p.muted,
        shape: btnShape.copyWith(side: BorderSide(color: b == Brightness.dark ? p.primary : p.text, width: 2)),
        padding: btnPad,
        textStyle: btnText,
        minimumSize: const Size(48, 48),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: p.text,
        side: inkSide,
        shape: btnShape,
        padding: btnPad,
        textStyle: btnText,
        minimumSize: const Size(48, 48),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: p.text,
        shape: btnShape,
        textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, decoration: TextDecoration.underline),
        minimumSize: const Size(48, 44),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(48, 48))),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: p.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(R.button), borderSide: inkSide),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(R.button), borderSide: inkSide),
      focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(R.button), borderSide: BorderSide(color: p.text, width: 2.5)),
      labelStyle: TextStyle(color: p.muted, fontWeight: FontWeight.w700),
      hintStyle: TextStyle(color: p.muted),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: p.bg,
      indicatorColor: p.mk,
      indicatorShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 64,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
            fontSize: 11.5,
            fontWeight: s.contains(WidgetState.selected) ? FontWeight.w900 : FontWeight.w600,
            color: s.contains(WidgetState.selected) ? p.text : p.muted,
          )),
      iconTheme: WidgetStateProperty.resolveWith(
          (s) => IconThemeData(color: s.contains(WidgetState.selected) ? p.onMk : p.muted, size: 23)),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: p.bg,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: p.line2,
      shape: RoundedRectangleBorder(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(10)),
        side: BorderSide(color: p.text, width: 2),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: p.surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.card), side: BorderSide(color: p.text, width: 2)),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: p.text,
      contentTextStyle: TextStyle(color: p.bg, fontSize: 14, fontWeight: FontWeight.w700),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.button)),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: p.mk,
        selectedForegroundColor: p.onMk,
        foregroundColor: p.text,
        side: inkSide,
        shape: btnShape,
        textStyle: const TextStyle(fontWeight: FontWeight.w800),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: p.surface,
      selectedColor: p.mk,
      side: BorderSide(color: p.text, width: 1.5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      labelStyle: TextStyle(color: p.text, fontWeight: FontWeight.w700, fontSize: 13),
    ),
    sliderTheme: SliderThemeData(
      activeTrackColor: p.text,
      inactiveTrackColor: p.surface2,
      thumbColor: p.mk,
      overlayColor: p.mk.withValues(alpha: 0.25),
      trackHeight: 6,
    ),
    switchTheme: SwitchThemeData(
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.mk : p.surface2),
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.onMk : p.muted),
      trackOutlineColor: WidgetStatePropertyAll(p.text),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: p.text, linearTrackColor: p.surface2),
  );
}
