import 'package:flutter/material.dart';

import 'api.dart';
import 'look.dart';
import 'main.dart';
import 'platform/platform.dart';

/// The customer's videos, shared by every page so the list never flickers.
final recents = ValueNotifier<List<Recent>>([]);
Future<void> loadRecents() async {
  loadAccount().ignore();
  recents.value = await api.recent();
}

/// The plan and credits, shown at the bottom of the list. null until the server answers.
final account = ValueNotifier<Account?>(null);
Future<void> loadAccount() async {
  try {
    account.value = await api.account();
  } catch (_) {
    // the credits just stay as they were; the page itself says when the server can't be reached
  }
}

/// The name the plans page goes by, as "current".
const plansPage = 'plans';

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
    if (id == null) return nav.popUntil((r) => r.isFirst);
    nav.pushNamedAndRemoveUntil(id == plansPage ? '/plans' : '/v/$id', (r) => r.isFirst);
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
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const SizedBox(width: 4),
                const AppMark(size: 32),
                const SizedBox(width: 10),
                const Expanded(
                  child: Text(appName, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, letterSpacing: -.3)),
                ),
                ValueListenableBuilder(
                  valueListenable: account,
                  builder: (context, a, _) => a == null || a.onTop ? const SizedBox.shrink() : _Upgrade(onTap: () => _open(context, plansPage)),
                ),
              ],
            ),
            const SizedBox(height: 20),
            SizedBox(
              height: 44,
              child: FilledButton.icon(
                onPressed: () => _open(context, null),
                icon: const Icon(Icons.add_rounded, size: 20),
                label: const Text('New video'),
              ),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(6, 24, 6, 10),
              child: Text(
                'YOUR VIDEOS',
                style: TextStyle(fontSize: 11, color: soft, fontWeight: FontWeight.w700, letterSpacing: 1.1),
              ),
            ),
            Expanded(
              child: ValueListenableBuilder(
                valueListenable: recents,
                builder: (context, list, _) => list.isEmpty
                    ? Align(
                        alignment: Alignment.topCenter,
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: bubble.withValues(alpha: .6),
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: rule),
                          ),
                          child: const Row(
                            children: [
                              Icon(Icons.movie_filter_outlined, size: 20, color: gold),
                              SizedBox(width: 12),
                              Expanded(
                                child: Text('Nothing here yet. Add a video to start.', style: TextStyle(color: soft, fontSize: 13.5, height: 1.4)),
                              ),
                            ],
                          ),
                        ),
                      )
                    : ListView(
                        padding: const EdgeInsets.only(bottom: 12),
                        children: [
                          for (final p in list)
                            _Row(
                              key: ValueKey(p.id),
                              video: p,
                              selected: p.id == current,
                              alwaysDelete: drawer,
                              onTap: () => _open(context, p.id),
                              onDelete: () => _delete(context, p),
                            ),
                        ],
                      ),
              ),
            ),
            const Divider(color: rule, height: 1),
            const SizedBox(height: 6),
            ValueListenableBuilder(
              valueListenable: account,
              builder: (context, a, _) => Material(
                color: current == plansPage ? hover : Colors.transparent,
                borderRadius: BorderRadius.circular(14),
                clipBehavior: Clip.antiAlias,
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                  leading: Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(color: bubble, borderRadius: BorderRadius.circular(11)),
                    child: const Icon(Icons.workspace_premium_outlined, size: 20, color: soft),
                  ),
                  title: const Text('Plans & credits', maxLines: 1, style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5)),
                  subtitle: a == null
                      ? null
                      : Text(
                          '${a.left} credit${a.left == 1 ? '' : 's'} left',
                          style: const TextStyle(color: gold, fontSize: 12.5, fontWeight: FontWeight.w700),
                        ),
                  onTap: () => _open(context, plansPage),
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// The gold "Get credits" pill next to the name (hidden on the monthly plan).
class _Upgrade extends StatelessWidget {
  const _Upgrade({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(99),
      child: Container(
        padding: const EdgeInsets.fromLTRB(9, 6, 12, 6),
        decoration: BoxDecoration(
          gradient: const LinearGradient(colors: [Color(0xFFFFCF3A), Color(0xFFF29A05)]),
          borderRadius: BorderRadius.circular(99),
          boxShadow: [BoxShadow(color: const Color(0xFFF29A05).withValues(alpha: .45), blurRadius: 12, offset: const Offset(0, 4), spreadRadius: -4)],
        ),
        child: const Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.star_rounded, size: 15, color: onGold),
            SizedBox(width: 4),
            Text('Get credits', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: onGold)),
          ],
        ),
      ),
    ),
  );
}

/// One video in the list: its first frame, its name, and delete.
class _Row extends StatefulWidget {
  const _Row({super.key, required this.video, required this.selected, required this.onTap, required this.onDelete, this.alwaysDelete = false});
  final Recent video;
  final bool selected, alwaysDelete;
  final VoidCallback onTap, onDelete;
  @override
  State<_Row> createState() => _RowState();
}

class _RowState extends State<_Row> {
  bool _over = false;

  @override
  Widget build(BuildContext context) {
    final v = widget.video;
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: MouseRegion(
        onEnter: (_) => setState(() => _over = true),
        onExit: (_) => setState(() => _over = false),
        child: Material(
          color: widget.selected ? hover : Colors.transparent,
          borderRadius: BorderRadius.circular(14),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: widget.onTap,
            hoverColor: hover,
            child: Padding(
              padding: const EdgeInsets.all(6),
              child: Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: SizedBox(
                      width: 40,
                      height: 40,
                      child: v.still == null
                          ? const ColoredBox(color: bubble, child: Icon(Icons.movie_outlined, size: 18, color: soft))
                          : Image.network(
                              link(v.still!).toString(),
                              fit: BoxFit.cover,
                              errorBuilder: (_, _, _) => const ColoredBox(color: bubble, child: Icon(Icons.movie_outlined, size: 18, color: soft)),
                            ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(v.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500)),
                  ),
                  if (_over || widget.selected || widget.alwaysDelete)
                    IconButton(
                      onPressed: widget.onDelete,
                      tooltip: 'Delete ${v.title}',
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
}
