import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'look.dart';

/// One thing the "+" button offers.
typedef AddChoice = ({IconData icon, String label, VoidCallback pick});

/// The message box: attached files on top, "+" on the left, send on the right.
class Composer extends StatelessWidget {
  const Composer({
    super.key,
    required this.text,
    required this.hint,
    required this.onSend,
    required this.choices,
    this.files = const [],
    this.enabled = true,
    this.progress,
    this.autofocus = false,
  });
  final TextEditingController text;
  final String hint;
  final VoidCallback onSend;
  final List<AddChoice> choices;
  final List<({String name, IconData icon, VoidCallback remove})> files;
  final bool enabled;
  final double? progress; // while uploading
  final bool autofocus;

  KeyEventResult _key(FocusNode _, KeyEvent e) {
    final enter = e.logicalKey == LogicalKeyboardKey.enter || e.logicalKey == LogicalKeyboardKey.numpadEnter;
    if (e is! KeyDownEvent || !enter || HardwareKeyboard.instance.isShiftPressed || text.value.composing.isValid) return KeyEventResult.ignored;
    if (enabled) onSend();
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: paper,
      borderRadius: BorderRadius.circular(28),
      border: Border.all(color: rule),
      boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 18, offset: Offset(0, 6))],
    ),
    padding: const EdgeInsets.all(8),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (files.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(6, 4, 6, 4),
            child: Wrap(spacing: 8, runSpacing: 8, children: [for (final f in files) _file(f)]),
          ),
        Focus(
          onKeyEvent: _key,
          child: TextField(
            controller: text,
            autofocus: autofocus,
            minLines: 1,
            maxLines: 7,
            maxLength: 2000,
            textCapitalization: TextCapitalization.sentences,
            style: const TextStyle(fontSize: 16, height: 1.45),
            decoration: InputDecoration(
              hintText: hint,
              counterText: '',
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              contentPadding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
            ),
          ),
        ),
        Row(
          children: [
            PopupMenuButton<AddChoice>(
              enabled: enabled,
              tooltip: 'Add a video, logo or music',
              position: PopupMenuPosition.over,
              onSelected: (c) => c.pick(),
              icon: const Icon(Icons.add, size: 24),
              itemBuilder: (_) => [
                for (final c in choices)
                  PopupMenuItem(
                    value: c,
                    child: Row(children: [Icon(c.icon, size: 20), const SizedBox(width: 12), Flexible(child: Text(c.label, style: const TextStyle(fontSize: 15)))]),
                  ),
              ],
            ),
            const Spacer(),
            if (progress case final k?)
              Padding(
                padding: const EdgeInsets.only(right: 10),
                child: Text('Uploading ${(k * 100).round().clamp(0, 100)}%', style: const TextStyle(fontSize: 14, color: soft)),
              ),
            IconButton.filled(
              onPressed: enabled ? onSend : null,
              tooltip: 'Send',
              style: IconButton.styleFrom(disabledBackgroundColor: const Color(0xFF2E2E34), disabledForegroundColor: soft),
              icon: const Icon(Icons.arrow_upward, size: 21),
            ),
          ],
        ),
      ],
    ),
  );

  Widget _file(({String name, IconData icon, VoidCallback remove}) f) => Container(
    constraints: const BoxConstraints(maxWidth: 240),
    padding: const EdgeInsets.only(left: 12),
    decoration: BoxDecoration(color: bubble, borderRadius: BorderRadius.circular(14)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(f.icon, size: 18),
        const SizedBox(width: 8),
        Flexible(child: Text(f.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14))),
        IconButton(onPressed: enabled ? f.remove : null, tooltip: 'Take out ${f.name}', visualDensity: VisualDensity.compact, icon: const Icon(Icons.close, size: 16)),
      ],
    ),
  );
}

/// Opens the phone's or browser's file chooser. Empty when the customer cancels.
Future<List<PlatformFile>> choose(FileType type, {bool many = false}) async =>
    many ? await FilePicker.pickFiles(type: type) : [?await FilePicker.pickFile(type: type)];
