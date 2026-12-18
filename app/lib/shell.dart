import 'package:flutter/material.dart';

import 'api.dart';
import 'look.dart';
import 'main.dart';
import 'platform/platform.dart';

/// The customer's videos, shared by every page so the list never flickers.
final recents = ValueNotifier<List<Recent>>([]);
Future<void> loadRecents() async => recents.value = await api.recent();

/// The frame around every page: the list of videos on the left (a drawer on small screens), a slim bar on top.
class Shell extends StatelessWidget {
  const Shell({super.key, required this.child, this.current, this.title = appName, this.action});
  final Widget child;
  final String? current; // id of the open video
  final String title;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width > 900;
    return Scaffold(
      drawer: wide
          ? null
          : Drawer(
              backgroundColor: side,
              shape: const RoundedRectangleBorder(),
              width: 290,
              child: _Sidebar(current: current, drawer: true),
            ),
      onDrawerChanged: coverPlayer,
      body: Row(
        children: [
          if (wide) SizedBox(width: 260, child: _Sidebar(current: current, drawer: false)),
          Expanded(
            child: SafeArea(
              child: Column(
                children: [
                  SizedBox(
                    height: 56,
                    child: Padding(
                      padding: EdgeInsets.only(left: wide ? 20 : 4, right: 14),
                      child: Row(
                        children: [
                          if (!wide)
                            Builder(
                              builder: (c) => IconButton(
                                onPressed: () => Scaffold.of(c).openDrawer(),
                                tooltip: 'Your videos',
                                icon: const Icon(Icons.menu),
                              ),
                            ),
                          Expanded(
                            child: Text(
                              title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
                            ),
                          ),
                          ?action,
                        ],
                      ),
                    ),
                  ),
                  Expanded(child: child),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Sidebar extends StatelessWidget {
  const _Sidebar({required this.current, required this.drawer});
  final String? current;
  final bool drawer;

  void _open(BuildContext context, String? id) {
    if (drawer) Navigator.pop(context);
    if (id == current) return;
    final nav = Navigator.of(context);
    id == null ? nav.popUntil((r) => r.isFirst) : nav.pushNamedAndRemoveUntil('/v/$id', (r) => r.isFirst);
  }

  Future<void> _delete(BuildContext context, Recent p) async {
    coverPlayer(true);
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delete this video?'),
        content: Text('"${p.title}" and all its edits will be gone for good.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep it')),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            style: FilledButton.styleFrom(backgroundColor: hot),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (!drawer) coverPlayer(false);
    if (yes != true || !context.mounted) return;
    final say = ScaffoldMessenger.of(context);
    try {
      await api.delete(p.id);
      if (context.mounted && p.id == current) _open(context, null);
      await loadRecents();
    } catch (e) {
      say.showSnackBar(SnackBar(content: Text(explain(e))));
    }
  }

  @override
  Widget build(BuildContext context) => Material(
    color: side,
    child: SafeArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 16, 20, 12),
            child: Text(appName, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, letterSpacing: -.4)),
          ),
          _Row(label: 'New video', icon: Icons.edit_outlined, selected: false, onTap: () => _open(context, null)),
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 22, 20, 6),
            child: Text('Your videos', style: TextStyle(fontSize: 13, color: soft)),
          ),
          Expanded(
            child: ValueListenableBuilder(
              valueListenable: recents,
              builder: (context, list, _) => list.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 20),
                      child: Text('Videos you edit show up here.', style: TextStyle(fontSize: 14, color: soft)),
                    )
                  : ListView(
                      padding: const EdgeInsets.only(bottom: 16),
                      children: [
                        for (final p in list)
                          _Row(
                            key: ValueKey(p.id),
                            label: p.title,
                            selected: p.id == current,
                            alwaysDelete: drawer,
                            onTap: () => _open(context, p.id),
                            onDelete: () => _delete(context, p),
                          ),
                      ],
                    ),
            ),
          ),
        ],
      ),
    ),
  );
}

class _Row extends StatefulWidget {
  const _Row({super.key, required this.label, required this.selected, required this.onTap, this.icon, this.onDelete, this.alwaysDelete = false});
  final String label;
  final IconData? icon;
  final bool selected, alwaysDelete;
  final VoidCallback onTap;
  final VoidCallback? onDelete;
  @override
  State<_Row> createState() => _RowState();
}

class _RowState extends State<_Row> {
  bool _over = false;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 1),
    child: MouseRegion(
      onEnter: (_) => setState(() => _over = true),
      onExit: (_) => setState(() => _over = false),
      child: Material(
        color: widget.selected ? hover : Colors.transparent,
        borderRadius: BorderRadius.circular(10),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: widget.onTap,
          hoverColor: hover,
          child: SizedBox(
            height: widget.alwaysDelete ? 46 : 38,
            child: Row(
              children: [
                const SizedBox(width: 12),
                if (widget.icon case final i?) ...[Icon(i, size: 19), const SizedBox(width: 10)],
                Expanded(
                  child: Text(widget.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14.5)),
                ),
                if (widget.onDelete != null && (_over || widget.selected || widget.alwaysDelete))
                  IconButton(
                    onPressed: widget.onDelete,
                    tooltip: 'Delete ${widget.label}',
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.delete_outline, size: 18, color: soft),
                  ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
