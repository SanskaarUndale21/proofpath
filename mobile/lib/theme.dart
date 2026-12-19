// Design tokens and Material 3 themes. Violet stamp ink on calm neutrals.
import 'package:google_fonts/google_fonts.dart';
import 'package:material_ui/material_ui.dart';

class PP extends ThemeExtension<PP> {
  const PP({
    required this.bg,
    required this.surface,
    required this.surface2,
    required this.line,
    required this.text,
    required this.muted,
    required this.primary,
    required this.ok,
    required this.warn,
    required this.bad,
  });

  final Color bg, surface, surface2, line, text, muted, primary, ok, warn, bad;

  static const light = PP(
    bg: Color(0xFFEEF1EE),
    surface: Color(0xFFFFFFFF),
    surface2: Color(0xFFF4F6F3),
    line: Color(0xFFDDE2DC),
    text: Color(0xFF182028),
    muted: Color(0xFF56606A),
    primary: Color(0xFF4A3DC4),
    ok: Color(0xFF157A5A),
    warn: Color(0xFFA65A0C),
    bad: Color(0xFFB8322C),
  );

  static const dark = PP(
    bg: Color(0xFF11152B),
    surface: Color(0xFF181D38),
    surface2: Color(0xFF20264A),
    line: Color(0xFF2A3158),
    text: Color(0xFFE9EBF5),
    muted: Color(0xFFA7ADC9),
    primary: Color(0xFFA197FF),
    ok: Color(0xFF52C99F),
    warn: Color(0xFFF0A85F),
    bad: Color(0xFFFF7A72),
  );

  static PP of(BuildContext c) => Theme.of(c).extension<PP>() ?? light;

  /// Soft tint of the primary ink for selected rows and icon wells.
  Color get primarySoft => primary.withValues(alpha: 0.12);

  @override
  PP copyWith({
    Color? bg,
    Color? surface,
    Color? surface2,
    Color? line,
    Color? text,
    Color? muted,
    Color? primary,
    Color? ok,
    Color? warn,
    Color? bad,
  }) =>
      PP(
        bg: bg ?? this.bg,
        surface: surface ?? this.surface,
        surface2: surface2 ?? this.surface2,
        line: line ?? this.line,
        text: text ?? this.text,
        muted: muted ?? this.muted,
        primary: primary ?? this.primary,
        ok: ok ?? this.ok,
        warn: warn ?? this.warn,
        bad: bad ?? this.bad,
      );

  @override
  PP lerp(ThemeExtension<PP>? other, double t) {
    if (other is! PP) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return PP(
      bg: l(bg, other.bg),
      surface: l(surface, other.surface),
      surface2: l(surface2, other.surface2),
      line: l(line, other.line),
      text: l(text, other.text),
      muted: l(muted, other.muted),
      primary: l(primary, other.primary),
      ok: l(ok, other.ok),
      warn: l(warn, other.warn),
      bad: l(bad, other.bad),
    );
  }
}

class R {
  static const hero = 16.0;
  static const card = 12.0;
  static const button = 10.0;
}

/// Heading face. Indic scripts fall back to Noto.
TextStyle heading(BuildContext c, double size, {FontWeight weight = FontWeight.w700, Color? color}) =>
    GoogleFonts.bricolageGrotesque(
      fontSize: size,
      fontWeight: weight,
      height: 1.15,
      letterSpacing: -0.2,
      color: color ?? PP.of(c).text,
    ).copyWith(fontFamilyFallback: _fallback);

List<String> get _fallback => [
      GoogleFonts.notoSansDevanagari().fontFamily!,
      GoogleFonts.notoSansKannada().fontFamily!,
    ];

ThemeData buildTheme(Brightness b) {
  final p = b == Brightness.dark ? PP.dark : PP.light;
  final scheme = ColorScheme(
    brightness: b,
    primary: p.primary,
    onPrimary: b == Brightness.dark ? const Color(0xFF11152B) : Colors.white,
    secondary: p.ok,
    onSecondary: Colors.white,
    error: p.bad,
    onError: Colors.white,
    surface: p.surface,
    onSurface: p.text,
    surfaceContainerLowest: p.surface,
    surfaceContainerLow: p.surface2,
    surfaceContainer: p.surface2,
    surfaceContainerHigh: p.surface2,
    surfaceContainerHighest: p.surface2,
    onSurfaceVariant: p.muted,
    outline: p.line,
    outlineVariant: p.line,
  );
  final base = ThemeData(brightness: b, useMaterial3: true, colorScheme: scheme);
  final body = GoogleFonts.notoSansTextTheme(base.textTheme).apply(
    bodyColor: p.text,
    displayColor: p.text,
    fontFamilyFallback: _fallback,
  );
  final btnShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.button));
  const btnPad = EdgeInsets.symmetric(horizontal: 18, vertical: 14);
  final btnText = GoogleFonts.notoSans(fontSize: 15, fontWeight: FontWeight.w600);
  return base.copyWith(
    scaffoldBackgroundColor: p.bg,
    canvasColor: p.bg,
    textTheme: body,
    extensions: [p],
    dividerColor: p.line,
    dividerTheme: DividerThemeData(color: p.line, thickness: 1, space: 1),
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg,
      foregroundColor: p.text,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: GoogleFonts.bricolageGrotesque(fontSize: 20, fontWeight: FontWeight.w700, color: p.text),
    ),
    cardTheme: CardThemeData(
      color: p.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.card), side: BorderSide(color: p.line)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: p.primary,
        foregroundColor: scheme.onPrimary,
        disabledBackgroundColor: p.line,
        shape: btnShape,
        padding: btnPad,
        textStyle: btnText,
        minimumSize: const Size(48, 48),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: p.text,
        side: BorderSide(color: p.line),
        shape: btnShape,
        padding: btnPad,
        textStyle: btnText,
        minimumSize: const Size(48, 48),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: p.primary, shape: btnShape, textStyle: btnText),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: p.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(R.button), borderSide: BorderSide(color: p.line)),
      enabledBorder:
          OutlineInputBorder(borderRadius: BorderRadius.circular(R.button), borderSide: BorderSide(color: p.line)),
      focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(R.button), borderSide: BorderSide(color: p.primary, width: 1.5)),
      labelStyle: TextStyle(color: p.muted),
      hintStyle: TextStyle(color: p.muted),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: p.surface,
      indicatorColor: p.primarySoft,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 66,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => GoogleFonts.notoSans(
            fontSize: 12,
            fontWeight: s.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w500,
            color: s.contains(WidgetState.selected) ? p.primary : p.muted,
          )),
      iconTheme: WidgetStateProperty.resolveWith(
          (s) => IconThemeData(color: s.contains(WidgetState.selected) ? p.primary : p.muted, size: 24)),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: p.surface,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: p.line,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(R.hero))),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: p.text,
      contentTextStyle: GoogleFonts.notoSans(color: p.bg, fontSize: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.button)),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: p.primarySoft,
        selectedForegroundColor: p.primary,
        side: BorderSide(color: p.line),
        shape: btnShape,
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: p.primary, linearTrackColor: p.line),
  );
}
