import 'package:flutter/material.dart';

import 'look.dart';
import 'platform/platform.dart';

/// How the cards in a video look. The ids match CARD_STYLES in server/plan.mjs;
/// the pictures are drawn by tools/style-pictures.mjs with the real graphics.
const cardStyles = {
  'glow': (name: 'Glow', about: 'Dark with neon light'),
  'clean': (name: 'Clean', about: 'White and simple'),
  'bold': (name: 'Bold', about: 'Strong solid colour'),
  'fade': (name: 'Fade', about: 'Black with rising colour'),
  'glass': (name: 'Glass', about: 'See-through'),
};

/// Returns the chosen id, '' for "Choose for me", or null when the customer closes it.
Future<String?> pickCardStyle(BuildContext context, {required String current, bool letClaude = false}) async {
  coverPlayer(true);
  try {
    return await showDialog<String>(
      context: context,
      builder: (_) => _Picker(current: current, letClaude: letClaude),
    );
  } finally {
    coverPlayer(false);
  }
}

class _Picker extends StatelessWidget {
  const _Picker({required this.current, required this.letClaude});
  final String current;
  final bool letClaude;

  @override
  Widget build(BuildContext context) {
    final room = (MediaQuery.sizeOf(context).width - 80).clamp(200.0, 600.0); // the dialog's own margins take 80
    final across = room > 500 ? 3 : 2, width = ((room - 14 * (across - 1)) / across).floorToDouble();
    return AlertDialog(
      title: const Text('Card style'),
      scrollable: true,
      insetPadding: const EdgeInsets.all(16),
      content: SizedBox(
        width: room,
        child: Wrap(
          spacing: 14,
          runSpacing: 16,
          children: [
            for (final MapEntry(key: id, value: s) in cardStyles.entries)
              SizedBox(
                width: width,
                child: _choice(context, id, s.name, s.about, Image.asset('assets/styles/$id.png', fit: BoxFit.cover, excludeFromSemantics: true)),
              ),
            if (letClaude)
              SizedBox(
                width: width,
                child: _choice(
                  context,
                  '',
                  'Choose for me',
                  'What suits the video',
                  const ColoredBox(color: bubble, child: Icon(Icons.auto_awesome_outlined, size: 30, color: soft)),
                ),
              ),
          ],
        ),
      ),
      actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel'))],
    );
  }

  Widget _choice(BuildContext context, String id, String name, String about, Widget picture) => Semantics(
    button: true,
    selected: id == current,
    child: InkWell(
      onTap: () => Navigator.pop(context, id),
      borderRadius: BorderRadius.circular(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            foregroundDecoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: id == current ? ink : rule, width: id == current ? 3 : 1),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: AspectRatio(aspectRatio: 1080 / 620, child: picture),
            ),
          ),
          const SizedBox(height: 7),
          Text(name, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, height: 1.3)),
          Text(about, style: const TextStyle(fontSize: 13, color: soft, height: 1.3)),
        ],
      ),
    ),
  );
}
