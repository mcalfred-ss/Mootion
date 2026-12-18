import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:gal/gal.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:webview_flutter_wkwebview/webview_flutter_wkwebview.dart';

import '../api.dart';

/// Only browsers need this; on a phone, drawers already sit above the player.
void coverPlayer(bool covered) {}

class PlayerControl {
  WebViewController? _web;
  void send(Map<String, Object> message) =>
      _web?.runJavaScript('window.command && window.command(${jsonEncode(message)})');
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
  late final WebViewController _web;

  @override
  void initState() {
    super.initState();
    final params = WebViewPlatform.instance is WebKitWebViewPlatform
        ? WebKitWebViewControllerCreationParams(allowsInlineMediaPlayback: true, mediaTypesRequiringUserAction: const {})
        : const PlatformWebViewControllerCreationParams();
    _web = WebViewController.fromPlatformCreationParams(params)
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0D0D0F))
      ..addJavaScriptChannel(
        'App',
        onMessageReceived: (m) {
          final time = (jsonDecode(m.message) as Map)['time'];
          if (mounted && time is num) widget.onTime(time.toDouble());
        },
      )
      // only our own player may run in here
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (r) =>
              r.url == 'about:blank' || r.url.startsWith('${server.origin}/') ? NavigationDecision.navigate : NavigationDecision.prevent,
        ),
      );
    if (_web.platform case final AndroidWebViewController a) a.setMediaPlaybackRequiresUserGesture(false);
    _web.loadRequest(link('/player.html?id=${widget.id}'));
    widget.control._web = _web;
  }

  @override
  void dispose() {
    widget.control._web = null;
    _web.loadRequest(Uri.parse('about:blank')); // stops the sound
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => WebViewWidget(controller: _web);
}

/// Saves into the phone's gallery. Returns what to tell the customer.
Future<String> saveVideo(Uri from, String name, ValueChanged<double> onPart) async {
  final clean = name.replaceAll(RegExp(r'[^\w \-]'), '').trim();
  final file = File('${(await getTemporaryDirectory()).path}/$clean edited.mp4');
  final client = http.Client();
  try {
    if (!await Gal.hasPermission() && !await Gal.requestPermission()) {
      throw Problem('Allow access to your photos so I can save the video there.');
    }
    final r = await client.send(http.Request('GET', from));
    if (r.statusCode != 200) throw Problem("I couldn't download the video. Please try again.");
    var got = 0;
    await r.stream.map((d) {
      got += d.length;
      onPart(got / (r.contentLength ?? got));
      return d;
    }).pipe(file.openWrite());
    await Gal.putVideo(file.path);
    return 'Saved to your gallery.';
  } on GalException {
    throw Problem("I couldn't save the video to your gallery. Check that your phone has free space.");
  } on IOException {
    throw Problem('The video did not finish saving. Check your connection and free space, then try again.');
  } on http.ClientException {
    throw Problem('The connection dropped. Please try again.');
  } finally {
    client.close();
    if (await file.exists()) await file.delete();
  }
}
