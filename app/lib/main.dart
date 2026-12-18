import 'package:flutter/material.dart';

import 'look.dart';
import 'plans_page.dart';
import 'project_page.dart';
import 'start_page.dart';

const appName = 'Mootion';

void main() => runApp(const App());

class App extends StatelessWidget {
  const App({super.key});

  static Route<void> _route(RouteSettings s) {
    final parts = Uri.parse(s.name ?? '/').pathSegments;
    final project = parts.length == 2 && parts[0] == 'v', plans = parts.length == 1 && parts[0] == 'plans';
    return PageRouteBuilder(
      settings: s,
      transitionDuration: Duration.zero, // the list on the left stays still, only the content changes
      reverseTransitionDuration: Duration.zero,
      pageBuilder: (_, _, _) => project
          ? ProjectPage(key: ValueKey(parts[1]), id: parts[1])
          : plans
          ? const PlansPage()
          : const StartPage(),
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: appName,
    debugShowCheckedModeBanner: false,
    theme: look,
    onGenerateRoute: _route,
    onGenerateInitialRoutes: (name) => [
      _route(const RouteSettings(name: '/')),
      if (name.startsWith('/v/') || name == '/plans') _route(RouteSettings(name: name)),
    ],
  );
}
