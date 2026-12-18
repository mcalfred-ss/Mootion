import 'dart:js_interop';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:web/web.dart' as web;

web.HTMLIFrameElement? _onScreen;

/// While a drawer or dialog is open, taps must reach it and not the player underneath.
void coverPlayer(bool covered) => _onScreen?.style.pointerEvents = covered ? 'none' : 'auto';

class PlayerControl {
  web.HTMLIFrameElement? _frame;
  void send(Map<String, Object> message) =>
      _frame?.contentWindow?.postMessage(message.jsify(), web.window.location.origin.toJS);
}

class PlayerView extends StatefulWidget {
  const PlayerView({super.key, required this.id, required this.control, required this.onTime});
  final String id;
  final PlayerControl control;
  final ValueChanged<double> onTime;
  @override
  State<PlayerView> createState() => _PlayerViewState();
}

class _PlayerViewState extends State<PlayerView> {
  late final JSFunction _listener = _hear.toJS;

  void _hear(web.MessageEvent e) {
    if (e.origin != web.window.location.origin || !mounted) return;
    final data = e.data.dartify();
    if (data is Map && data['player'] == widget.id && data['time'] is num) widget.onTime((data['time'] as num).toDouble());
  }

  @override
  void initState() {
    super.initState();
    web.window.addEventListener('message', _listener);
  }

  @override
  void dispose() {
    web.window.removeEventListener('message', _listener);
    widget.control._frame = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => HtmlElementView.fromTagName(
    tagName: 'iframe',
    onElementCreated: (e) {
      final frame = e as web.HTMLIFrameElement;
      frame
        ..src = '/player.html?id=${widget.id}'
        ..allow = 'autoplay'
        ..title = 'Your video';
      frame.style
        ..border = '0'
        ..width = '100%'
        ..height = '100%';
      widget.control._frame = _onScreen = frame;
    },
  );
}

Future<String> saveVideo(Uri from, String name, ValueChanged<double> onPart) async {
  await launchUrl(from, webOnlyWindowName: '_self');
  return 'Saving to your downloads.';
}
