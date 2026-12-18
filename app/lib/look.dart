import 'package:flutter/material.dart';

const paper = Color(0xFF0D0D0F), side = Color(0xFF141416), bubble = Color(0xFF1C1C20), hover = Color(0xFF26262B);
const ink = Color(0xFFF2F2F2), soft = Color(0xFF9A9A9F), rule = Color(0xFF2E2E34), hot = Color(0xFFE04530);
const gold = Color(0xFFF2B705), onGold = Color(0xFF1A1300), good = Color(0xFF5CE08F); // plans and credits

/// The app's mark: a play button on a warm tile.
class AppMark extends StatelessWidget {
  const AppMark({super.key, this.size = 32});
  final double size;
  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFFFF5A52), Color(0xFFFF9A3C)]),
      borderRadius: BorderRadius.circular(size * .3),
      boxShadow: [BoxShadow(color: const Color(0xFFFF5A52).withValues(alpha: .35), blurRadius: 12, offset: const Offset(0, 4), spreadRadius: -4)],
    ),
    child: Icon(Icons.play_arrow_rounded, color: Colors.white, size: size * .66),
  );
}

/// The chat column never gets wider than this, so lines stay easy to read.
const readable = 768.0;

Color parseColor(String hex) => Color(0xFF000000 | int.parse(hex.substring(1), radix: 16));

Color graphicColor(String name, String accent) => switch (name) {
  'red' => const Color(0xFFFF5A52),
  'green' => const Color(0xFF28AA5A),
  'blue' => const Color(0xFF4682EB),
  'amber' => const Color(0xFFEBA014),
  'purple' => const Color(0xFF8C6EEB),
  'orange' => const Color(0xFFF58232),
  _ => parseColor(accent),
};

String clock(double s) => '${s ~/ 60}:${(s % 60).floor().toString().padLeft(2, '0')}';

const _button = TextStyle(fontFamily: 'Inter', fontWeight: FontWeight.w600, fontSize: 14);
OutlineInputBorder _border(Color c) => OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c));

final look = ThemeData(
  brightness: Brightness.dark,
  fontFamily: 'Inter',
  scaffoldBackgroundColor: paper,
  canvasColor: paper,
  dividerColor: rule,
  colorScheme: const ColorScheme.dark(
    primary: ink,
    onPrimary: paper,
    secondary: ink,
    error: hot,
    surface: paper,
    onSurface: ink,
    onSurfaceVariant: soft,
    outline: rule,
    outlineVariant: rule,
  ),
  textTheme: const TextTheme(bodyMedium: TextStyle(fontSize: 16, height: 1.5, color: ink), bodyLarge: TextStyle(fontSize: 16, color: ink)),
  iconTheme: const IconThemeData(color: ink),
  filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: const StadiumBorder(), textStyle: _button)),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: OutlinedButton.styleFrom(
      foregroundColor: soft,
      side: const BorderSide(color: rule),
      shape: const StadiumBorder(),
      textStyle: const TextStyle(fontFamily: 'Inter', fontSize: 14),
    ),
  ),
  textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: soft, textStyle: _button)),
  popupMenuTheme: PopupMenuThemeData(
    color: side,
    surfaceTintColor: Colors.transparent,
    elevation: 6,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(16),
      side: const BorderSide(color: rule),
    ),
  ),
  dialogTheme: DialogThemeData(
    backgroundColor: side,
    surfaceTintColor: Colors.transparent,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    titleTextStyle: const TextStyle(fontFamily: 'Inter', fontSize: 19, fontWeight: FontWeight.w600, color: ink),
  ),
  bottomSheetTheme: const BottomSheetThemeData(backgroundColor: side, surfaceTintColor: Colors.transparent),
  drawerTheme: const DrawerThemeData(backgroundColor: side),
  snackBarTheme: const SnackBarThemeData(backgroundColor: hover, contentTextStyle: TextStyle(color: ink)),
  progressIndicatorTheme: const ProgressIndicatorThemeData(color: ink),
  inputDecorationTheme: InputDecorationThemeData(
    hintStyle: const TextStyle(color: soft),
    border: _border(rule),
    enabledBorder: _border(rule),
    focusedBorder: _border(ink),
  ),
);
