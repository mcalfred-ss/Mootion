import 'dart:async';
import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// Where the server runs. In a browser it is the page's own address.
/// For a phone: flutter run --dart-define=SERVER=https://...
const _server = String.fromEnvironment('SERVER', defaultValue: 'http://localhost:4321');
final Uri server = Uri.parse(kIsWeb ? Uri.base.origin : _server);
Uri link(String path) => server.resolve(path);

/// A problem written for the customer, safe to show as it is.
class Problem implements Exception {
  Problem(this.text);
  final String text;
  @override
  String toString() => text;
}

String explain(Object e) => e is Problem ? e.text : 'Something went wrong. Please try again.';

class Graphic {
  Graphic(Map<String, dynamic> j)
    : at = (j['at'] as num).toDouble(),
      out = (j['out'] as num).toDouble(),
      color = j['color'],
      type = j['type'] as String? ?? 'cards',
      name = [
        if (j['type'] != 'product' && j['type'] != 'profile') j['heading'] as String? ?? '',
        for (final i in j['items'] ?? const []) i['title'] as String,
      ].firstWhere((s) => s.isNotEmpty, orElse: () => _names[j['type']] ?? 'Graphic');
  final double at, out;
  final String color, name, type;
  String get kind => _kinds[type] ?? 'Card';
  static const _names = {'stat': 'Number', 'gauge': 'Big number', 'chart': 'Chart', 'ranked': 'Ranking'};
  static const _kinds = {
    'cards': 'Card',
    'stat': 'Stat',
    'gauge': 'Number',
    'chart': 'Chart',
    'ranked': 'Rank',
    'product': 'Product',
    'profile': 'Person',
    'fan': 'Fan',
    'flow': 'Flow',
    'before_after': 'Compare',
    'checklist': 'Checklist',
    'title': 'Title',
  };
}

class Still {
  Still(Map<String, dynamic> j) : at = (j['t'] as num).toDouble(), file = j['file'] as String;
  final double at;
  final String file;
}

class Project {
  Project(this._j);
  final Map<String, dynamic> _j;

  String get id => _j['id'];
  String get title => _j['title'];
  bool get working => _j['status'] == 'working';
  String? get error => _j['error'];
  String? get step => _j['step']?['name'];
  double get stepPart => (_j['step']?['part'] as num? ?? 0).toDouble();
  bool get edited => _j['plan'] != null;
  int get rev => _j['rev'] ?? 0;
  bool get canUndo => _j['canUndo'] == true;
  String get accent => _j['brand']['color'];
  String get cardStyle => _j['plan']?['card_style'] ?? 'glow';
  double get duration => (_j['video']?['duration'] as num?)?.toDouble() ?? 0;
  String get captions => _j['plan']?['captions'] ?? 'reveal';
  String get music => _j['plan']?['music'] ?? 'none';
  String? get sound => _j['sound'] as String?;
  List<({bool mine, String text})> get chat => [
    for (final m in _j['chat']) (mine: m['from'] == 'user', text: m['text'] as String),
  ];
  List<String> get ideas => [for (final s in _j['plan']?['suggestions'] ?? []) s as String];
  late final List<Graphic> graphics = [for (final g in _j['plan']?['graphics'] ?? []) Graphic(g)];
  late final List<Still> stills = [for (final s in _j['video']?['stills'] ?? []) Still(s)];
  List<({double at, String type})> get transitions => [
    for (final t in _j['plan']?['transitions'] ?? []) (at: (t['at'] as num).toDouble(), type: t['type'] as String? ?? 'cut'),
  ];

  /// null, "working", "done" or "error"
  String? get download => _j['download']?['state'];
  double get downloadPart => (_j['download']?['part'] as num? ?? 0).toDouble();
  Uri get downloadLink => link('/files/$id/${_j['download']['file']}?save');
  bool get busy => working || download == 'working';
}

typedef Recent = ({String id, String title, String? still});

/// The customer's plan and credits, with the prices from the server's plans.json.
class Account {
  Account(this.j);
  final Map<String, dynamic> j;
  Map<String, dynamic> get config => j['config'];
  List<Map<String, dynamic>> get plans => [for (final p in config['plans']) p as Map<String, dynamic>];
  Map<String, dynamic> get plan => j['plan'];
  bool get yearly => j['billing'] == 'year';
  bool get onTop => plan['id'] == plans.last['id'];
  int get left => j['creditsLeft'] as int;
  int get planLeft => j['planLeft'] as int;
  int get planTotal => j['planTotal'] as int;
  int get extraLeft => j['extraLeft'] as int;
  DateTime get renews => DateTime.parse(j['renews']);
}

class Api {
  Api([http.Client? client]) : _http = client ?? http.Client();
  final http.Client _http;

  Future<dynamic> _call(String method, String path, [Object? body]) async {
    final http.Response r;
    try {
      final q = http.Request(method, link('/api$path'));
      if (body != null) {
        q.headers['content-type'] = 'application/json';
        q.body = jsonEncode(body);
      }
      r = await http.Response.fromStream(await _http.send(q).timeout(const Duration(seconds: 30)));
    } catch (_) {
      throw Problem("I can't reach the server. Check your connection and try again.");
    }
    return _read(r);
  }

  dynamic _read(http.Response r) {
    dynamic data;
    try {
      data = jsonDecode(utf8.decode(r.bodyBytes));
    } on FormatException {
      data = null;
    }
    if (r.statusCode >= 300 || data == null) {
      throw Problem(data is Map && data['error'] is String ? data['error'] : 'Something went wrong. Please try again.');
    }
    return data;
  }

  Future<List<Recent>> recent() async => [
    for (final p in await _call('GET', '/projects')) (id: p['id'] as String, title: p['title'] as String, still: p['still'] as String?),
  ];
  Future<Project> get(String id) async => Project(await _call('GET', '/projects/$id'));
  Future<Project> create(String title, String prompt, String name, String color, String cardStyle) async => Project(
    await _call('POST', '/projects', {
      'title': title,
      'prompt': prompt,
      'cardStyle': cardStyle,
      'brand': {'name': name, 'color': color},
    }),
  );
  Future<Project> act(String id, String what, [Map<String, Object?> data = const {}]) async =>
      Project(await _call('POST', '/projects/$id/$what', data));
  Future<void> delete(String id) => _call('DELETE', '/projects/$id');
  Future<Account> account() async => Account(await _call('GET', '/account'));
  Future<Account> changeAccount(Map<String, Object?> what) async => Account(await _call('POST', '/account', what));

  Future<void> upload(String id, String kind, PlatformFile file, void Function(int bytes) onSent) async {
    final to = link('/api/projects/$id/files').replace(queryParameters: {'kind': kind, 'name': file.name});
    final q = http.StreamedRequest('PUT', to)..contentLength = await file.length();
    final bytes = file.readAsByteStream().map((d) {
      onSent(d.length);
      return d;
    });
    final http.Response r;
    try {
      final answer = _http.send(q);
      unawaited(
        q.sink.addStream(bytes).then((_) => q.sink.close()).catchError((Object e) {
          q.sink.addError(e);
          q.sink.close();
        }),
      );
      r = await http.Response.fromStream(await answer);
    } catch (_) {
      throw Problem('The upload stopped. Please try again.');
    }
    _read(r);
  }
}

Api api = Api();
