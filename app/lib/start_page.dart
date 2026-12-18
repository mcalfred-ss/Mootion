import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'card_styles.dart';
import 'composer.dart';
import 'look.dart';
import 'shell.dart';

/// A new video: one question and the message box.
class StartPage extends StatefulWidget {
  const StartPage({super.key});
  @override
  State<StartPage> createState() => _StartPageState();
}

class _StartPageState extends State<StartPage> {
  static const _ideas = {
    'Make an advert': "Make this an exciting advert that gets people to buy. It's for ",
    'Explain something': 'Make this easy to follow, with steps and key points on screen.',
    'Only captions': 'Only add captions. No other graphics and no music.',
  };
  final _text = TextEditingController();
  final _clips = <PlatformFile>[], _photos = <PlatformFile>[];
  PlatformFile? _logo, _music;
  String _style = ''; // card style; empty = Claude chooses
  String _name = '', _color = '#ff5a52';
  String? _problem;
  double? _sent; // not null while uploading

  @override
  void initState() {
    super.initState();
    loadRecents().catchError((Object e) => _fail(explain(e)));
    SharedPreferences.getInstance().then((s) {
      if (!mounted) return;
      setState(() {
        _name = s.getString('brand') ?? '';
        _color = s.getString('color') ?? _color;
      });
    });
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _fail(String message) {
    if (mounted) setState(() => _problem = message);
  }

  Future<void> _add(FileType type, void Function(List<PlatformFile>) use, {bool many = false}) async {
    try {
      final files = await choose(type, many: many);
      if (!mounted || files.isEmpty) return;
      setState(() {
        use(files);
        _problem = null;
      });
    } catch (_) {
      _fail("I couldn't open that file. Please try another one.");
    }
  }

  void _addVideo() => _add(FileType.video, _clips.addAll, many: true);

  Future<void> _pickStyle() async {
    final id = await pickCardStyle(context, current: _style, letClaude: true);
    if (id != null && mounted) setState(() => _style = id);
  }

  Future<void> _brand() async {
    final r = await showDialog<({String name, String color})>(context: context, builder: (_) => _BrandDialog(name: _name, color: _color));
    if (r == null || !mounted) return;
    setState(() {
      _name = r.name;
      _color = r.color;
    });
    final s = await SharedPreferences.getInstance();
    await s.setString('brand', r.name);
    await s.setString('color', r.color);
  }

  Future<void> _send() async {
    if (_sent != null) return;
    if (_clips.isEmpty) return _fail('Add a video first, then press send.');
    setState(() {
      _sent = 0;
      _problem = null;
    });
    try {
      final files = [for (final c in _clips) ('clip', c), for (final f in _photos) ('photo', f), if (_logo case final f?) ('logo', f), if (_music case final f?) ('track', f)];
      var all = 0, sent = 0;
      for (final (_, f) in files) {
        all += await f.length() ?? 0;
      }
      final title = _clips.first.name.replaceFirst(RegExp(r'\.[^.]+$'), '');
      final p = await api.create(title, _text.text, _name, _color, _style);
      for (final (kind, f) in files) {
        await api.upload(p.id, kind, f, (n) {
          sent += n;
          if (mounted) setState(() => _sent = all == 0 ? 0 : sent / all);
        });
      }
      await api.act(p.id, 'start');
      if (!mounted) return;
      setState(() {
        _clips.clear();
        _photos.clear();
        _style = '';
        _text.clear();
        _logo = _music = null;
        _sent = null;
      });
      loadRecents().ignore();
      // if they opened another video while this uploaded, leave them there
      if (ModalRoute.of(context)?.isCurrent ?? false) Navigator.pushNamed(context, '/v/${p.id}');
    } catch (e) {
      _sent = null;
      _fail(explain(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = _sent != null;
    return Shell(
      child: LayoutBuilder(
        builder: (context, box) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: box.maxHeight - 40),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: readable),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'What video are we making?',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 28, fontWeight: FontWeight.w600, letterSpacing: -.6, height: 1.25),
                    ),
                    const SizedBox(height: 28),
                    Composer(
                      text: _text,
                      hint: _clips.isEmpty ? 'Add a video and say what you want' : 'What is it about, and how should it feel?',
                      enabled: !busy,
                      progress: _sent,
                      onSend: _send,
                      files: [
                        for (final c in _clips) (name: c.name, icon: Icons.movie_outlined, remove: () => setState(() => _clips.remove(c))),
                        for (final f in _photos) (name: f.name, icon: Icons.photo_outlined, remove: () => setState(() => _photos.remove(f))),
                        if (_logo case final f?) (name: f.name, icon: Icons.image_outlined, remove: () => setState(() => _logo = null)),
                        if (_music case final f?) (name: f.name, icon: Icons.music_note_outlined, remove: () => setState(() => _music = null)),
                        if (cardStyles[_style] case final s?) (name: '${s.name} cards', icon: Icons.style_outlined, remove: () => setState(() => _style = '')),
                      ],
                      choices: [
                        (icon: Icons.movie_outlined, label: 'Video', pick: _addVideo),
                        (icon: Icons.photo_outlined, label: 'Pictures for the cards', pick: () => _add(FileType.image, _photos.addAll, many: true)),
                        (icon: Icons.image_outlined, label: 'Logo', pick: () => _add(FileType.image, (f) => _logo = f.first)),
                        (icon: Icons.music_note_outlined, label: 'Music', pick: () => _add(FileType.audio, (f) => _music = f.first)),
                        (icon: Icons.style_outlined, label: 'Card style', pick: _pickStyle),
                        (icon: Icons.palette_outlined, label: 'Brand name and colour', pick: _brand),
                      ],
                    ),
                    if (_problem case final problem?)
                      Padding(
                        padding: const EdgeInsets.only(top: 14),
                        child: Semantics(
                          liveRegion: true,
                          child: Text(problem, textAlign: TextAlign.center, style: const TextStyle(color: hot)),
                        ),
                      ),
                    const SizedBox(height: 18),
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (_clips.isEmpty)
                          FilledButton.icon(onPressed: busy ? null : _addVideo, icon: const Icon(Icons.movie_outlined, size: 18), label: const Text('Choose a video')),
                        OutlinedButton.icon(onPressed: busy ? null : _pickStyle, icon: const Icon(Icons.style_outlined, size: 17), label: const Text('Card style')),
                        for (final MapEntry(:key, :value) in _ideas.entries)
                          OutlinedButton(
                            onPressed: busy ? null : () => _text.value = TextEditingValue(text: value, selection: TextSelection.collapsed(offset: value.length)),
                            child: Text(key),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _BrandDialog extends StatefulWidget {
  const _BrandDialog({required this.name, required this.color});
  final String name, color;
  @override
  State<_BrandDialog> createState() => _BrandDialogState();
}

class _BrandDialogState extends State<_BrandDialog> {
  static const _colors = ['#ff5a52', '#f5c400', '#4ade80', '#60a5fa', '#a78bfa', '#fb923c', '#f472b6', '#ffffff'];
  late final _name = TextEditingController(text: widget.name);
  final _code = TextEditingController();
  late String _color = widget.color;

  @override
  void dispose() {
    _name.dispose();
    _code.dispose();
    super.dispose();
  }

  void _typed(String v) {
    final m = RegExp(r'^#?([0-9a-fA-F]{6})$').firstMatch(v.trim());
    if (m != null) setState(() => _color = '#${m[1]!.toLowerCase()}');
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Your brand'),
    scrollable: true,
    content: SizedBox(
      width: 360,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(height: 6),
          TextField(
            controller: _name,
            maxLength: 24,
            decoration: const InputDecoration(labelText: 'Name', helperText: 'Shown small in the corner of the video', counterText: ''),
          ),
          const SizedBox(height: 18),
          const Text('Colour', style: TextStyle(fontSize: 14, color: soft)),
          const SizedBox(height: 4),
          Wrap(children: [for (final c in {..._colors, _color}) _swatch(c)]),
          const SizedBox(height: 10),
          TextField(controller: _code, onChanged: _typed, decoration: const InputDecoration(labelText: 'Or type your colour code', hintText: '#F5C400')),
        ],
      ),
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
      FilledButton(onPressed: () => Navigator.pop(context, (name: _name.text.trim(), color: _color)), child: const Text('Save')),
    ],
  );

  Widget _swatch(String c) => Semantics(
    button: true,
    selected: c == _color,
    label: 'Colour $c',
    child: InkResponse(
      onTap: () => setState(() => _color = c),
      radius: 24,
      child: Container(
        width: 34,
        height: 34,
        margin: const EdgeInsets.all(5),
        decoration: BoxDecoration(
          color: parseColor(c),
          shape: BoxShape.circle,
          border: Border.all(color: c == _color ? ink : rule, width: c == _color ? 3 : 1),
        ),
      ),
    ),
  );
}
