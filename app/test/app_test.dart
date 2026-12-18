import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mootion/api.dart';
import 'package:mootion/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('start page fits a small phone, and asks for a video first', (t) async {
    t.view.physicalSize = const Size(360, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    api = Api(MockClient((_) async => http.Response('[{"id":"a","title":"Old clip"}]', 200)));
    await t.pumpWidget(const App());
    await t.pumpAndSettle();
    await t.tap(find.byTooltip('Send'));
    await t.pumpAndSettle();
    expect(find.textContaining('Add a video first'), findsOneWidget);
    await t.tap(find.byTooltip('Add a video, logo or music'));
    await t.pumpAndSettle();
    await t.tap(find.text('Brand name and colour'));
    await t.pumpAndSettle();
    expect(find.text('Your brand'), findsOneWidget);
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
    await t.tap(find.byTooltip('Your videos'));
    await t.pumpAndSettle();
    expect(find.text('Old clip'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('a card style can be picked, seen and taken out again on a small phone', (t) async {
    t.view.physicalSize = const Size(360, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    api = Api(MockClient((_) async => http.Response('[]', 200)));
    await t.pumpWidget(const App());
    await t.pumpAndSettle();
    await t.ensureVisible(find.text('Card style'));
    await t.tap(find.text('Card style'));
    await t.pumpAndSettle();
    await t.tap(find.text('Clean'));
    await t.pumpAndSettle();
    expect(find.text('Clean cards'), findsOneWidget);
    await t.tap(find.byTooltip('Take out Clean cards'));
    await t.pumpAndSettle();
    expect(find.text('Clean cards'), findsNothing);
    expect(t.takeException(), isNull);
  });

  testWidgets('a failed first edit explains itself and can be tried again', (t) async {
    final calls = <String>[];
    api = Api(
      MockClient((q) async {
        calls.add('${q.method} ${q.url.path}');
        if (q.url.path == '/api/projects') return http.Response('[]', 200);
        return http.Response(
          jsonEncode({
            'id': 'a',
            'title': 'My clip',
            'status': 'error',
            'error': 'That file has no video in it.',
            'brand': {'color': '#ff5a52'},
            'chat': [],
          }),
          200,
        );
      }),
    );
    await t.pumpWidget(const App());
    t.state<NavigatorState>(find.byType(Navigator)).pushNamed('/v/a');
    await t.pumpAndSettle();
    expect(find.text('That file has no video in it.'), findsOneWidget);
    await t.tap(find.text('Try again'));
    await t.pumpAndSettle();
    expect(calls, contains('POST /api/projects/a/start'));
  });

  test('server messages reach the customer; anything else becomes a plain sentence', () async {
    Matcher says(String text) => throwsA(isA<Problem>().having((p) => p.text, 'text', startsWith(text)));
    api = Api(MockClient((_) async => http.Response('{"error":"Up to 12 clips, please"}', 400)));
    await expectLater(api.get('a'), says('Up to 12 clips'));
    api = Api(MockClient((_) async => http.Response('<html>502</html>', 502)));
    await expectLater(api.get('a'), says('Something went wrong'));
  });
}
