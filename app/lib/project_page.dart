import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import 'api.dart';
import 'card_styles.dart';
import 'composer.dart';
import 'look.dart';
import 'platform/platform.dart';
import 'shell.dart';

/// One video: the chat about it, with the video beside it (Prompt / Edit tabs on small screens).
class ProjectPage extends StatefulWidget {
  const ProjectPage({super.key, required this.id});
  final String id;
  @override
  State<ProjectPage> createState() => _ProjectPageState();
}

enum _MobileTab { prompt, edit }

enum _Lane { video, audio, text, motion }

/// "set:" choices the app switches itself (free, instant); the others go to Claude.
const _captionChoices = [
  (icon: Icons.subtitles_outlined, title: 'Soft reveal', about: 'Words appear as they are spoken', ask: 'set:reveal'),
  (icon: Icons.text_fields_rounded, title: 'Bold captions', about: 'Heavy capitals, spoken word coloured', ask: 'set:bold'),
  (icon: Icons.format_size_rounded, title: 'Bigger and clearer', about: 'Keep the same style, easier to read', ask: 'Make the captions bigger and clearer.'),
  (icon: Icons.spellcheck_rounded, title: 'Fix wrong words', about: 'Correct names and misheard speech', ask: 'Fix any wrong words in the captions, especially names.'),
  (icon: Icons.subtitles_off_outlined, title: 'No captions', about: 'Take all captions off', ask: 'set:none'),
];

const _transitionChoices = [
  (icon: Icons.swipe_rounded, title: 'Sweep', about: 'A glass panel slides across', type: 'sweep'),
  (icon: Icons.flash_on_rounded, title: 'Flash', about: 'A quick bright flash', type: 'flash'),
  (icon: Icons.dark_mode_outlined, title: 'Dip', about: 'Goes through black for a beat', type: 'dip'),
  (icon: Icons.zoom_in_rounded, title: 'Zoom', about: 'A short zoom punch', type: 'zoom'),
  (icon: Icons.block, title: 'No transition here', about: 'Remove any transition at this time', type: 'none'),
];

class _ProjectPageState extends State<ProjectPage> {
  final _player = PlayerControl(), _text = TextEditingController(), _scroll = ScrollController();
  final _playerKey = GlobalKey(); // keeps the player alive when the screen turns
  PlatformFile? _logo, _music;
  final _photos = <PlatformFile>[];
  Project? _p;
  String? _problem;
  double _time = 0;
  double? _saving, _sent;
  int _shown = 0; // which version the player shows
  int? _clip; // selected motion graphic on the timeline
  _Lane _lane = _Lane.video; // which track is selected
  _MobileTab _tab = _MobileTab.prompt;
  final _timelineScroll = ScrollController();
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _refresh();
    if (recents.value.isEmpty) loadRecents().ignore();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _text.dispose();
    _scroll.dispose();
    _timelineScroll.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    try {
      final p = await api.get(widget.id);
      if (mounted) _take(p);
    } catch (e) {
      if (!mounted) return;
      if (_p == null) return setState(() => _problem = explain(e));
      _again(const Duration(seconds: 3)); // the connection dropped for a moment; keep what is on screen
    }
  }

  void _again(Duration d) {
    _timer?.cancel();
    _timer = Timer(d, _refresh);
  }

  void _take(Project p) {
    if (p.working != _p?.working) loadAccount().ignore(); // an edit took credits, or gave them back
    final talked = p.chat.length != _p?.chat.length || p.working != _p?.working;
    final justDone = p.edited && _p != null && !_p!.edited; // stay on Prompt; the small preview opens Edit
    setState(() {
      _p = p;
      _problem = null;
      if (justDone) _tab = _MobileTab.prompt;
    });
    if (p.edited && !p.working && p.rev != _shown) {
      if (_shown != 0) _player.send({'reload': true});
      _shown = p.rev;
    }
    if (talked) _toEnd();
    _timer?.cancel();
    if (p.busy) _again(const Duration(seconds: 1));
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  });

  void _fail(Object e) {
    if (!mounted) return;
    setState(() => _problem = explain(e));
    _toEnd();
  }

  Future<bool> _act(String what, [Map<String, Object?> data = const {}]) async {
    _timer?.cancel(); // an older answer must not overwrite this one
    try {
      final p = await api.act(widget.id, what, data);
      if (mounted) _take(p);
      return true;
    } catch (e) {
      _fail(e);
      if (mounted && (_p?.busy ?? false)) _again(const Duration(seconds: 1));
      return false;
    }
  }

  /// "at" tells Claude what is on screen, so "this card" makes sense.
  Future<bool> _ask(String t) => _act('message', {'text': t, 'at': _time});

  Future<void> _send() async {
    if (_p!.working || _sent != null) return;
    final files = [for (final f in _photos) ('photo', f), if (_logo case final f?) ('logo', f), if (_music case final f?) ('track', f)];
    var t = _text.text.trim();
    if (t.isEmpty && _photos.isNotEmpty) t = _photos.length == 1 ? 'Use the picture I added.' : 'Use the pictures I added.';
    if (t.isEmpty && files.isEmpty) return;
    final typed = _text.text;
    _text.clear();
    var ok = false;
    try {
      for (final (kind, f) in files) {
        final size = await f.length() ?? 0;
        var sent = 0;
        await api.upload(widget.id, kind, f, (n) {
          sent += n;
          if (mounted) setState(() => _sent = size == 0 ? 0 : sent / size);
        });
        if (kind == 'photo') _photos.remove(f); // it is on the server now; trying again must not add it twice
      }
      if (!mounted) return;
      setState(() => _sent = null);
      // music and a logo: the app switches them on itself, never Claude (free)
      final settings = {if (files.any((f) => f.$1 == 'track')) 'music': 'customer_track', if (files.any((f) => f.$1 == 'logo')) 'show_brand': true};
      ok = true;
      if (settings.isNotEmpty) {
        ok = await _act('set', settings);
        if (ok && mounted) setState(() => _logo = _music = null); // done; trying the message again must not add them twice
      }
      // only words or pictures go to Claude
      if (ok && t.isNotEmpty) ok = await _ask(t);
    } catch (e) {
      _sent = null;
      _fail(e);
    }
    if (!mounted) return;
    if (ok) {
      setState(() => _logo = _music = null);
    } else if (_text.text.isEmpty) {
      _text.text = typed.trim().isEmpty ? t : typed;
    }
  }

  Future<void> _add(FileType type, void Function(PlatformFile) use) async {
    try {
      final files = await choose(type);
      if (mounted && files.isNotEmpty) setState(() => use(files.first));
    } catch (_) {
      _fail(Problem("I couldn't open that file. Please try another one."));
    }
  }

  Future<void> _pickStyle() async {
    final id = await pickCardStyle(context, current: _p!.cardStyle);
    if (id != null && mounted && id != _p!.cardStyle) await _act('style', {'style': id});
  }

  Future<T?> _sheet<T>(String title, List<({IconData icon, String title, String about, T value})> choices) async {
    coverPlayer(true);
    try {
      return await showModalBottomSheet<T>(
        context: context,
        backgroundColor: paper,
        showDragHandle: true,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
        builder: (c) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
                  child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                ),
                for (final o in choices)
                  ListTile(
                    leading: Icon(o.icon, color: ink),
                    title: Text(o.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: Text(o.about, style: const TextStyle(color: soft, fontSize: 13)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    onTap: () => Navigator.pop(c, o.value),
                  ),
              ],
            ),
          ),
        ),
      );
    } finally {
      coverPlayer(false);
    }
  }

  Future<void> _pickCaptions() async {
    final ask = await _sheet<String>('Captions', [
      for (final o in _captionChoices) (icon: o.icon, title: o.title, about: o.about, value: o.ask),
    ]);
    if (ask == null || !mounted) return;
    ask.startsWith('set:') ? await _act('set', {'captions': ask.substring(4)}) : await _toolAsk(ask);
  }

  Future<void> _pickTransition() async {
    final type = await _sheet<String>('Transition at ${clock(_time)}', [
      for (final o in _transitionChoices) (icon: o.icon, title: o.title, about: o.about, value: o.type),
    ]);
    if (type == null || !mounted) return;
    await _act('transition', {'at': _time, 'type': type == 'none' ? null : type});
  }

  Future<void> _pickCut() async {
    final p = _p;
    if (p == null || p.duration < 1.5) return;
    final at = _time.clamp(0.2, p.duration - 0.2);
    final choice = await _sheet<({double from, double to})>('Cut at ${clock(_time)}', [
      (icon: Icons.vertical_align_top, title: 'Remove before here', about: 'Keep from this moment to the end', value: (from: 0.0, to: at)),
      (icon: Icons.vertical_align_bottom, title: 'Remove after here', about: 'Keep from the start to this moment', value: (from: at, to: p.duration)),
      (icon: Icons.content_cut, title: 'Remove one second here', about: 'Cut out a short bite around the playhead', value: (from: (at - .5).clamp(0.0, p.duration), to: (at + .5).clamp(0.0, p.duration))),
    ]);
    if (choice == null || !mounted) return;
    await _act('cut', {'from': choice.from, 'to': choice.to});
  }

  Future<void> _download() async {
    if (_p!.download != 'done') {
      await _act('download');
      return;
    }
    final say = ScaffoldMessenger.of(context);
    setState(() => _saving = 0);
    String result;
    try {
      result = await saveVideo(_p!.downloadLink, _p!.title, (k) {
        if (mounted) setState(() => _saving = k);
      });
    } catch (e) {
      result = explain(e);
    }
    say.showSnackBar(SnackBar(content: Text(result)));
    if (mounted) setState(() => _saving = null);
  }

  @override
  Widget build(BuildContext context) {
    final p = _p;
    return Shell(
      current: widget.id,
      title: p?.title ?? '',
      action: p != null && p.edited ? _downloadButton(p) : null,
      child: p == null ? Center(child: _problem == null ? const CircularProgressIndicator(strokeWidth: 2) : _cannotOpen()) : _page(p),
    );
  }

  Widget _cannotOpen() => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      Text(_problem!, textAlign: TextAlign.center),
      const SizedBox(height: 12),
      FilledButton(
        onPressed: () {
          setState(() => _problem = null);
          _refresh();
        },
        child: const Text('Try again'),
      ),
    ],
  );

  Widget _downloadButton(Project p) {
    final making = p.download == 'working', saving = _saving;
    final label = saving != null
        ? 'Saving ${(saving * 100).round()}%'
        : making
        ? 'Preparing ${(p.downloadPart * 100).round()}%'
        : switch (p.download) {
            'done' => 'Save video',
            'error' => 'Failed, try again',
            _ => 'Download',
          };
    return FilledButton(
      onPressed: p.working || making || saving != null ? null : _download,
      child: Text(label, style: const TextStyle(fontFeatures: [FontFeature.tabularFigures()])),
    );
  }

  Widget _page(Project p) => LayoutBuilder(
    builder: (context, box) {
      if (!p.edited) return _talk(p);
      final beside = box.maxWidth > 820;
      final player = KeyedSubtree(
        key: _playerKey,
        child: PlayerView(
          id: p.id,
          control: _player,
          onTime: (t) {
            if ((t - _time).abs() > .05) setState(() => _time = t);
          },
        ),
      );
      final edit = _editPane(p, player);
      if (!beside) {
        return Column(
          children: [
            _mobileTabs(),
            Expanded(
              child: IndexedStack(
                index: _tab == _MobileTab.edit ? 1 : 0,
                sizing: StackFit.expand,
                children: [
                  _talk(p, openEdit: () => setState(() => _tab = _MobileTab.edit)),
                  edit,
                ],
              ),
            ),
          ],
        );
      }
      return Row(
        children: [
          Expanded(child: _talk(p)),
          SizedBox(
            width: (box.maxWidth * .46).clamp(380, 720).floorToDouble(),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(0, 0, 16, 10),
              child: edit,
            ),
          ),
        ],
      );
    },
  );

  /// CapCut-style edit: smaller preview, multi-track timeline, core tools.
  Widget _editPane(Project p, Widget player) => Column(
    children: [
      Expanded(flex: 5, child: player),
      _timeline(p),
      _editTools(p),
    ],
  );

  void _seekTo(double t) {
    final d = _p?.duration ?? 0;
    final at = t.clamp(0, d > 0 ? d - .05 : 0).toDouble();
    setState(() => _time = at);
    _player.send({'seek': at});
  }

  Future<void> _toolAsk(String text) async {
    setState(() => _tab = _MobileTab.prompt);
    await _ask(text);
  }

  Future<void> _toolMusic() async {
    try {
      final files = await choose(FileType.audio);
      if (!mounted || files.isEmpty) return;
      setState(() {
        _music = files.first;
        _tab = _MobileTab.prompt;
      });
      await _send();
    } catch (_) {
      _fail(Problem("I couldn't open that file. Please try another one."));
    }
  }

  /// Centered Prompt / Edit pills on phones, so the video is not squeezed above the chat.
  Widget _mobileTabs() => Padding(
    padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
    child: Center(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: bubble,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: rule),
        ),
        child: Padding(
          padding: const EdgeInsets.all(3),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _tabPill('Prompt', _MobileTab.prompt),
              _tabPill('Edit', _MobileTab.edit),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _tabPill(String label, _MobileTab tab) {
    final on = _tab == tab;
    return Material(
      color: on ? ink : Colors.transparent,
      shape: const StadiumBorder(),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => setState(() => _tab = tab),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 9),
          child: Text(
            label,
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: on ? paper : soft),
          ),
        ),
      ),
    );
  }

  static const _tlBg = Color(0xFF121214), _tlTrack = Color(0xFF1C1C20), _tlMute = Color(0xFF8A8A90), _tlPlay = Color(0xFF5AA8FF);

  void _pickLane(_Lane lane, {int? clip, double? seek}) {
    setState(() {
      _lane = lane;
      _clip = clip; // a title on the text lane or a graphic on the motion lane
    });
    if (seek != null) _seekTo(seek);
  }

  /// CapCut-style multi-track: video, audio, text, motions (overlay) + playhead.
  Widget _timeline(Project p) {
    final duration = p.duration <= 0 ? 1.0 : p.duration;
    return ColoredBox(
      color: _tlBg,
      child: SizedBox(
        height: 236,
        child: LayoutBuilder(
          builder: (context, box) {
            const rail = 36.0;
            final room = (box.maxWidth - rail).clamp(120.0, 4000.0);
            final pps = (room / duration).clamp(8.0, 48.0);
            final width = duration * pps;
            return Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  width: rail,
                  child: Column(
                    children: [
                      const SizedBox(height: 22),
                      _railIcon(Icons.videocam_outlined, _Lane.video),
                      _railIcon(Icons.volume_up_outlined, _Lane.audio),
                      _railIcon(Icons.text_fields_rounded, _Lane.text),
                      _railIcon(Icons.layers_outlined, _Lane.motion),
                    ],
                  ),
                ),
                Expanded(
                  child: GestureDetector(
                    behavior: HitTestBehavior.translucent,
                    onHorizontalDragUpdate: (d) => _seekTo((_timelineScroll.offset + d.localPosition.dx) / pps),
                    child: SingleChildScrollView(
                      controller: _timelineScroll,
                      scrollDirection: Axis.horizontal,
                      child: SizedBox(
                        width: width,
                        child: Stack(
                          children: [
                            Column(
                              children: [
                                _timeRuler(duration, pps),
                                _videoTrack(p, duration, pps),
                                _audioTrack(p, duration, pps),
                                _textTrack(p, duration, pps),
                                _motionTrack(p, duration, pps),
                              ],
                            ),
                            Positioned(
                              left: (_time * pps).clamp(0, width - 1),
                              top: 0,
                              bottom: 0,
                              child: IgnorePointer(
                                child: Container(width: 2, color: _tlPlay, child: Align(alignment: Alignment.topCenter, child: Container(width: 10, height: 10, decoration: const BoxDecoration(color: _tlPlay, shape: BoxShape.circle)))),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _railIcon(IconData icon, _Lane lane) => Expanded(
    child: Center(child: Icon(icon, size: 16, color: _lane == lane ? _tlPlay : _tlMute)),
  );

  Widget _timeRuler(double duration, double pps) {
    final step = duration > 60 ? 10.0 : duration > 20 ? 5.0 : 2.0;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (d) => _seekTo(d.localPosition.dx / pps),
      child: SizedBox(
        height: 22,
        child: Stack(
          children: [
            for (var t = 0.0; t <= duration + .01; t += step)
              Positioned(
                left: t * pps,
                top: 4,
                child: Text('${t.round()}s', style: const TextStyle(fontSize: 10, color: _tlMute, fontFeatures: [FontFeature.tabularFigures()])),
              ),
          ],
        ),
      ),
    );
  }

  BoxDecoration _laneBox(_Lane lane, {Color? fill = _tlTrack}) => BoxDecoration(
    color: fill,
    borderRadius: BorderRadius.circular(8),
    border: Border.all(color: _lane == lane ? _tlPlay : const Color(0xFF2A2A30), width: _lane == lane ? 2 : 1),
  );

  Widget _videoTrack(Project p, double duration, double pps) {
    final stills = p.stills.isEmpty ? [Still({'t': 0, 'file': 'still-0.jpg'})] : p.stills;
    final slice = duration / stills.length;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: GestureDetector(
        onTapDown: (d) => _pickLane(_Lane.video, seek: d.localPosition.dx / pps),
        child: SizedBox(
          height: 48,
          child: DecoratedBox(
            decoration: _laneBox(_Lane.video, fill: null),
            position: DecorationPosition.foreground, // the stills would hide the outline
            child: ClipRRect(
              borderRadius: BorderRadius.circular(7),
              child: Row(
                children: [
                  for (final s in stills)
                    SizedBox(
                      width: slice * pps,
                      height: 48,
                      child: Image.network(
                        link('/files/${p.id}/${s.file}?r=${p.rev}').toString(),
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => const ColoredBox(color: Color(0xFF2A2A30)),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _audioTrack(Project p, double duration, double pps) {
    final has = p.sound != null || p.music != 'none';
    final label = switch (p.music) {
      'soft_beat' => 'Soft beat',
      'calm' => 'Calm',
      'customer_track' => 'Your music',
      _ => has ? 'Soundtrack' : 'No audio',
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: GestureDetector(
        onTapDown: (d) => _pickLane(_Lane.audio, seek: d.localPosition.dx / pps),
        child: SizedBox(
          height: 36,
          child: DecoratedBox(
            decoration: _laneBox(_Lane.audio),
            child: has
                ? Stack(
                    children: [
                      Positioned.fill(
                        child: CustomPaint(painter: _WavePainter(color: const Color(0xFF3D8F6E).withValues(alpha: .85))),
                      ),
                      Positioned(left: 10, top: 0, bottom: 0, child: Center(child: Text(label, style: const TextStyle(fontSize: 11, color: Colors.white70, fontWeight: FontWeight.w600)))),
                    ],
                  )
                : const Center(child: Text('No sound yet · tap Audio below', style: TextStyle(fontSize: 11, color: _tlMute))),
          ),
        ),
      ),
    );
  }

  /// Captions and title cards only — separate from motion graphics.
  Widget _textTrack(Project p, double duration, double pps) {
    final caps = <({double at, double out, String kind, String name, Color tint, bool on, VoidCallback? onTap, VoidCallback? onLong})>[
      if (p.captions != 'none')
        (
          at: 0,
          out: duration,
          kind: 'Caption',
          name: p.captions == 'bold' ? 'Bold captions' : 'Soft captions',
          tint: const Color(0xFF6B7CFF),
          on: _lane == _Lane.text,
          onTap: () => _pickLane(_Lane.text, seek: _time),
          onLong: p.working ? null : _pickCaptions,
        ),
      for (var i = 0; i < p.graphics.length; i++)
        if (p.graphics[i].type == 'title')
          (
            at: p.graphics[i].at,
            out: p.graphics[i].out,
            kind: 'Title',
            name: p.graphics[i].name,
            tint: graphicColor(p.graphics[i].color, p.accent),
            on: _lane == _Lane.text && _clip == i,
            onTap: () => _pickLane(_Lane.text, clip: i, seek: p.graphics[i].at + .2),
            onLong: p.working ? null : () => _act('remove', {'index': i, 'rev': p.rev}),
          ),
    ];
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: GestureDetector(
        onTapDown: (d) => _pickLane(_Lane.text, seek: d.localPosition.dx / pps),
        child: _capsuleLane(_Lane.text, caps, pps, empty: 'No captions · tap Captions below'),
      ),
    );
  }

  /// Motion graphics + transitions — the overlay lane.
  Widget _motionTrack(Project p, double duration, double pps) {
    final caps = <({double at, double out, String kind, String name, Color tint, bool on, VoidCallback? onTap, VoidCallback? onLong})>[
      for (var i = 0; i < p.graphics.length; i++)
        if (p.graphics[i].type != 'title')
          (
            at: p.graphics[i].at,
            out: p.graphics[i].out,
            kind: p.graphics[i].kind,
            name: p.graphics[i].name,
            tint: graphicColor(p.graphics[i].color, p.accent),
            on: _lane == _Lane.motion && _clip == i,
            onTap: () => _pickLane(_Lane.motion, clip: i, seek: p.graphics[i].at + .2),
            onLong: p.working ? null : () => _act('remove', {'index': i, 'rev': p.rev}),
          ),
      for (final t in p.transitions)
        (
          at: t.at,
          out: (t.at + 1.2).clamp(0.0, duration).toDouble(),
          kind: 'Transition',
          name: t.type.isEmpty ? t.type : t.type[0].toUpperCase() + t.type.substring(1),
          tint: const Color(0xFFC47AFF),
          on: _lane == _Lane.motion && _clip == null && (_time - t.at).abs() < .6,
          onTap: () => _pickLane(_Lane.motion, seek: t.at),
          onLong: p.working ? null : () => _act('transition', {'at': t.at, 'type': null}),
        ),
    ];
    return GestureDetector(
      onTapDown: (d) => _pickLane(_Lane.motion, seek: d.localPosition.dx / pps),
      child: _capsuleLane(_Lane.motion, caps, pps, empty: 'No graphics yet · ask for some, or tap Transition'),
    );
  }

  Widget _capsuleLane(_Lane lane, List<({double at, double out, String kind, String name, Color tint, bool on, VoidCallback? onTap, VoidCallback? onLong})> caps, double pps, {required String empty}) {
    return SizedBox(
      height: 40,
      child: DecoratedBox(
        decoration: _laneBox(lane),
        child: caps.isEmpty
            ? Center(child: Text(empty, style: const TextStyle(fontSize: 11, color: _tlMute)))
            : Stack(
                children: [
                  for (final c in caps)
                    Positioned(
                      left: c.at * pps,
                      width: ((c.out - c.at) * pps).clamp(28, double.infinity),
                      top: 5,
                      bottom: 5,
                      child: GestureDetector(
                        onTap: c.onTap,
                        onLongPress: c.onLong,
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 120),
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          decoration: BoxDecoration(
                            color: c.tint.withValues(alpha: .85),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: c.on ? _tlPlay : Colors.white24, width: c.on ? 2 : 1),
                          ),
                          child: Align(
                            alignment: Alignment.centerLeft,
                            child: Text(
                              '${c.kind} | ${c.name}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11, color: Colors.white, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
      ),
    );
  }

  /// Core CapCut-style tools — cut, transitions, then the rest.
  Widget _editTools(Project p) {
    final busy = p.working || _sent != null;
    final tools = <({IconData icon, String label, VoidCallback? onTap})>[
      (icon: Icons.undo_rounded, label: 'Undo', onTap: !busy && p.canUndo ? () => _act('undo') : null),
      (icon: Icons.content_cut, label: 'Cut', onTap: busy ? null : _pickCut),
      (icon: Icons.animation_outlined, label: 'Transition', onTap: busy ? null : _pickTransition),
      (icon: Icons.style_outlined, label: 'Cards', onTap: busy ? null : _pickStyle),
      (icon: Icons.closed_caption_outlined, label: 'Captions', onTap: busy ? null : _pickCaptions),
      (icon: Icons.music_note_outlined, label: 'Audio', onTap: busy ? null : _toolMusic),
      (icon: Icons.chat_bubble_outline_rounded, label: 'Ask', onTap: busy ? null : () => setState(() => _tab = _MobileTab.prompt)),
    ];
    return Material(
      color: paper,
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 78,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(10, 6, 10, 8),
            itemCount: tools.length,
            separatorBuilder: (_, _) => const SizedBox(width: 4),
            itemBuilder: (_, i) {
              final t = tools[i], on = t.onTap != null;
              return InkWell(
                onTap: t.onTap,
                borderRadius: BorderRadius.circular(12),
                child: SizedBox(
                  width: 68,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(t.icon, size: 26, color: on ? ink : rule),
                      const SizedBox(height: 6),
                      Text(t.label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: on ? soft : rule)),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _talk(Project p, {VoidCallback? openEdit}) {
    final busy = p.working, problem = _problem ?? (busy ? null : p.error);
    Widget column(Widget child) => Center(
      child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: readable), child: child),
    );
    return Column(
      children: [
        Expanded(
          child: SingleChildScrollView(
            controller: _scroll,
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
            child: column(
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _attached(p.title),
                  for (final m in p.chat) ...[
                    _message(m.text, m.mine),
                    // after each answer, so a new edit brings the preview down with it
                    if (!m.mine && openEdit != null && p.edited && !busy) _videoPreview(p, openEdit),
                  ],
                  if (busy) _Progress(p),
                  if (problem != null) _trouble(p, problem),
                  if (!busy && p.edited) _next(p),
                ],
              ),
            ),
          ),
        ),
        if (p.edited)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
            child: column(
              Composer(
                text: _text,
                hint: 'Ask for a change',
                enabled: !busy && _sent == null,
                progress: _sent,
                onSend: _send,
                files: [
                  for (final f in _photos) (name: f.name, icon: Icons.photo_outlined, remove: () => setState(() => _photos.remove(f))),
                  if (_logo case final f?) (name: f.name, icon: Icons.image_outlined, remove: () => setState(() => _logo = null)),
                  if (_music case final f?) (name: f.name, icon: Icons.music_note_outlined, remove: () => setState(() => _music = null)),
                ],
                choices: [
                  (icon: Icons.photo_outlined, label: 'Picture for a card', pick: () => _add(FileType.image, _photos.add)),
                  (icon: Icons.style_outlined, label: 'Card style', pick: _pickStyle),
                  (icon: Icons.image_outlined, label: 'Logo', pick: () => _add(FileType.image, (f) => _logo = f)),
                  (icon: Icons.music_note_outlined, label: 'Music', pick: () => _add(FileType.audio, (f) => _music = f)),
                ],
              ),
            ),
          ),
      ],
    );
  }

  /// Small upright preview under each answer; tap opens the Edit tab.
  Widget _videoPreview(Project p, VoidCallback openEdit) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Align(
      alignment: Alignment.centerRight,
      child: Semantics(
        button: true,
        label: 'Open your video to play or tweak it',
        child: Material(
          color: bubble,
          borderRadius: BorderRadius.circular(18),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: openEdit,
            child: SizedBox(
              width: 112,
              height: 168,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image.network(
                    link('/files/${p.id}/still-0.jpg?r=${p.rev}').toString(),
                    fit: BoxFit.cover,
                    errorBuilder: (_, _, _) => const ColoredBox(color: hover, child: Icon(Icons.movie_outlined, size: 36, color: soft)),
                  ),
                  const ColoredBox(color: Color(0x33000000)),
                  const Center(
                    child: DecoratedBox(
                      decoration: BoxDecoration(color: Color(0x99000000), shape: BoxShape.circle),
                      child: Padding(
                        padding: EdgeInsets.all(10),
                        child: Icon(Icons.play_arrow_rounded, color: Colors.white, size: 28),
                      ),
                    ),
                  ),
                  const Positioned(
                    left: 10,
                    right: 10,
                    bottom: 10,
                    child: Text('Edit', textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );

  Widget _attached(String name) => Align(
    alignment: Alignment.centerRight,
    child: Container(
      margin: const EdgeInsets.only(left: 48, bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        border: Border.all(color: rule),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.movie_outlined, size: 20),
          const SizedBox(width: 10),
          Flexible(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14))),
        ],
      ),
    ),
  );

  Widget _message(String text, bool mine) => Align(
    alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
    child: Container(
      margin: EdgeInsets.only(bottom: 20, left: mine ? 48 : 0),
      padding: mine ? const EdgeInsets.symmetric(horizontal: 18, vertical: 11) : EdgeInsets.zero,
      decoration: mine ? BoxDecoration(color: bubble, borderRadius: BorderRadius.circular(22)) : null,
      child: SelectableText(text, style: const TextStyle(fontSize: 16, height: 1.55)),
    ),
  );

  Widget _trouble(Project p, String problem) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(liveRegion: true, child: Text(problem, style: const TextStyle(color: hot))),
        if (!p.edited && !p.working)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: FilledButton(onPressed: () => _act('start'), child: const Text('Try again')),
          ),
      ],
    ),
  );

  /// Under the last answer: ideas in one horizontal row you can swipe.
  Widget _next(Project p) => SizedBox(
    height: 42,
    child: ListView(
      scrollDirection: Axis.horizontal,
      children: [
        if (p.canUndo) ...[
          OutlinedButton.icon(onPressed: () => _act('undo'), icon: const Icon(Icons.undo, size: 17), label: const Text('Undo')),
          const SizedBox(width: 8),
        ],
        OutlinedButton.icon(onPressed: _sent == null ? _pickStyle : null, icon: const Icon(Icons.style_outlined, size: 17), label: const Text('Card style')),
        for (final s in p.ideas) ...[
          const SizedBox(width: 8),
          OutlinedButton(onPressed: _sent == null ? () => _ask(s) : null, child: Text(s)),
        ],
      ],
    ),
  );
}

/// Decorative soundtrack bars for the audio lane.
class _WavePainter extends CustomPainter {
  _WavePainter({required this.color});
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = color;
    const gap = 3.0, bar = 2.0;
    for (var x = 6.0; x < size.width - 4; x += gap + bar) {
      final h = 6.0 + (x * 17 % 19);
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x, (size.height - h) / 2, bar, h), const Radius.circular(1)), paint);
    }
  }

  @override
  bool shouldRepaint(covariant _WavePainter old) => old.color != color;
}

/// What is happening right now, written like an answer being prepared.
class _Progress extends StatelessWidget {
  const _Progress(this.p);
  final Project p;
  // the step names come from server/index.mjs
  static const _steps = [
    'Getting your video ready',
    'Listening to what you say',
    'Watching your video',
    'Designing your graphics',
    'Making the sounds',
  ];

  @override
  Widget build(BuildContext context) {
    final now = _steps.indexOf(p.step ?? ''), first = !p.edited;
    final part = p.stepPart > 0 ? '  ${(p.stepPart * 100).round()}%' : '';
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (first)
            for (final s in _steps.take(now < 0 ? 0 : now)) _line(const Icon(Icons.check, size: 18, color: soft), s, soft),
          Semantics(
            liveRegion: true,
            child: _line(
              const Padding(padding: EdgeInsets.all(2), child: CircularProgressIndicator(strokeWidth: 2)),
              '${p.step ?? 'Working'}$part',
              ink,
            ),
          ),
          if (first)
            const Padding(
              padding: EdgeInsets.only(top: 10),
              child: Text('This usually takes a few minutes. You can close this and come back.', style: TextStyle(fontSize: 14, color: soft)),
            ),
        ],
      ),
    );
  }

  Widget _line(Widget mark, String text, Color color) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      children: [
        SizedBox(width: 18, height: 18, child: mark),
        const SizedBox(width: 12),
        Flexible(child: Text(text, style: TextStyle(color: color))),
      ],
    ),
  );
}
