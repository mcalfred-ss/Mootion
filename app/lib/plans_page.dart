import 'dart:convert';

import 'package:flutter/material.dart';

import 'api.dart';
import 'look.dart';
import 'shell.dart';

/// Credits left, packs to buy (like data bundles), what things cost, and the monthly plan for businesses.
/// Prices come from the server's plans.json.
class PlansPage extends StatefulWidget {
  const PlansPage({super.key});
  @override
  State<PlansPage> createState() => _PlansPageState();
}

class _PlansPageState extends State<PlansPage> {
  bool? _yearlyPick; // what the Monthly / Yearly switch was set to
  bool _posting = false;
  bool _preview = false; // the server can't give the account yet: show sample numbers

  /// Sample numbers (the prices from plans.json) so the page can be seen before the server counts credits.
  static Map<String, dynamic> get _sample => jsonDecode(_sampleJson) as Map<String, dynamic>;
  static const _sampleJson = r'''{"plan": {"id": "payg", "name": "Pay as you go", "price": 0, "credits": 0, "features": ["Buy credits only when you need them", "Credits you buy never run out"]}, "billing": "month", "renews": "2027-01-18", "periodStart": "2026-12-18", "planLeft": 0, "planTotal": 0, "extraLeft": 4, "creditsLeft": 4, "usage": {}, "config": {"country": "Ghana", "currency": "GHS", "currencySymbol": "GHS ", "payments": "Mobile Money (MTN MoMo, Telecel Cash, AirtelTigo Money) and cards", "welcome": 4, "creditsPerVideo": 4, "packs": [{"id": "starter", "name": "Starter", "credits": 30, "price": 50}, {"id": "popular", "name": "Popular", "credits": 70, "price": 100, "tag": "Most popular"}, {"id": "big", "name": "Big", "credits": 160, "price": 200, "tag": "Best value"}], "plans": [{"id": "payg", "name": "Pay as you go", "price": 0, "credits": 0, "features": ["Buy credits only when you need them", "Credits you buy never run out"]}, {"id": "business", "name": "Business", "price": 300, "yearly": 3000, "yearlyCredits": 3600, "credits": 300, "features": ["300 credits every month", "About 75 videos a month", "Cheapest price per credit", "Add a pack any time in busy months"]}], "costs": [{"action": "first", "label": "A new video (the first edit)", "credits": 2}, {"action": "change", "label": "Each change you ask for in the chat", "credits": 1}], "free": ["Cut", "Transitions", "Card style", "Captions style", "Adding your music", "Adding your logo", "Undo", "Removing a graphic", "Downloading your video"]}, "paymentsReady": false}''';

  bool get _yearly => _yearlyPick ?? account.value?.yearly ?? false;

  @override
  void initState() {
    super.initState();
    _load();
    if (recents.value.isEmpty) loadRecents().ignore();
  }

  Future<void> _load() async {
    try {
      account.value = await api.account();
    } catch (_) {
      if (!mounted) return;
      account.value = Account(_sample);
      setState(() => _preview = true);
    }
  }

  Future<void> _retry() async {
    try {
      account.value = await api.account();
      if (mounted) setState(() => _preview = false);
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Still not counting credits. Restart the server and try again.')));
    }
  }

  /// In the preview a tap only changes the numbers on screen.
  Account _pretend(Account a, Map<String, Object?> what) {
    final j = Map<String, dynamic>.of(a.j);
    if (what['action'] == 'pack') {
      final pack = _packs(a).firstWhere((p) => p['id'] == what['pack']);
      j['extraLeft'] = (j['extraLeft'] as int) + (pack['credits'] as int);
    } else {
      final plan = a.plans.firstWhere((p) => p['id'] == what['plan']), year = what['billing'] == 'year';
      final total = year ? (plan['yearlyCredits'] ?? plan['credits'] * 12) as int : plan['credits'] as int;
      j.addAll({'plan': plan, 'billing': what['billing'], 'planTotal': total, 'planLeft': total});
    }
    j['creditsLeft'] = (j['planLeft'] as int) + (j['extraLeft'] as int);
    return Account(j);
  }

  Future<void> _change(Map<String, Object?> what, String done) async {
    if (_posting) return; // a double tap counts once
    _posting = true;
    final say = ScaffoldMessenger.of(context);
    try {
      account.value = _preview ? _pretend(account.value!, what) : await api.changeAccount(what);
      say.showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      say.showSnackBar(SnackBar(content: Text(explain(e))));
    } finally {
      _posting = false;
    }
  }

  @override
  Widget build(BuildContext context) => Shell(
    current: plansPage,
    title: 'Plans & credits',
    child: ValueListenableBuilder(
      valueListenable: account,
      builder: (context, a, _) => a == null
          ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
              children: [
                Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 640),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_preview) _previewNote(),
                        _hero(a),
                        const SizedBox(height: 24),
                        _packsSection(a),
                        const SizedBox(height: 24),
                        _costs(a),
                        const SizedBox(height: 24),
                        _business(a),
                      ],
                    ),
                  ),
                ),
              ],
            ),
    ),
  );

  Widget _previewNote() => Container(
    margin: const EdgeInsets.only(bottom: 16),
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(color: gold.withValues(alpha: .1), borderRadius: BorderRadius.circular(16), border: Border.all(color: gold.withValues(alpha: .4))),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.visibility_outlined, size: 20, color: gold),
        const SizedBox(width: 12),
        const Expanded(
          child: Text(
            "Preview with sample numbers. The server isn't counting credits yet. Restart it to see your real credits.",
            style: TextStyle(fontSize: 13.5, height: 1.4),
          ),
        ),
        TextButton(onPressed: _retry, child: const Text('Check again')),
      ],
    ),
  );

  Widget _label(String t) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 0, 4, 10),
    child: Text(t.toUpperCase(), style: const TextStyle(fontSize: 11.5, color: soft, fontWeight: FontWeight.w700, letterSpacing: 1.1)),
  );

  BoxDecoration _box({bool on = false}) => BoxDecoration(
    color: bubble,
    borderRadius: BorderRadius.circular(22),
    border: Border.all(color: on ? gold : rule, width: on ? 2 : 1),
  );

  int _perVideo(Account a) => (a.config['creditsPerVideo'] as int?) ?? 4;

  /// "about 3 videos": a video is its first edit plus a couple of changes.
  String _videos(Account a, int credits) {
    final n = credits ~/ _perVideo(a);
    return n < 1 ? 'less than 1 video' : 'about $n video${n == 1 ? '' : 's'}';
  }

  List<Map> _packs(Account a) => [for (final t in a.config['packs'] ?? const []) t as Map];

  /// Credits left, and what they are worth in videos.
  Widget _hero(Account a) {
    const white = Color(0xFFFFFFFF), dim = Color(0xA8FFFFFF);
    final monthly = a.planTotal > 0;
    final ring = monthly ? (a.planLeft / a.planTotal).clamp(0, 1).toDouble() : (a.left > 0 ? 1.0 : 0.0);
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: const Color(0xFF221A0A), // a deep warm card behind the gold
        borderRadius: BorderRadius.circular(28),
        border: Border.all(color: gold.withValues(alpha: .25)),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 88,
            height: 88,
            child: Stack(
              alignment: Alignment.center,
              children: [
                SizedBox.expand(
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: ring),
                    duration: const Duration(milliseconds: 900),
                    curve: Curves.easeOutCubic,
                    builder: (_, v, _) => CircularProgressIndicator(value: v, strokeWidth: 8, backgroundColor: white.withValues(alpha: .14), color: gold, strokeCap: StrokeCap.round),
                  ),
                ),
                Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(_num(a.left), style: const TextStyle(fontSize: 25, fontWeight: FontWeight.w800, color: white, letterSpacing: -.5, height: 1.1)),
                    const Text('credits', style: TextStyle(fontSize: 11, color: dim)),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(width: 18),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                  decoration: BoxDecoration(color: gold, borderRadius: BorderRadius.circular(99)),
                  child: Text('${a.plan['name']}${a.yearly && monthly ? ' · Yearly' : ''}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: onGold)),
                ),
                const SizedBox(height: 8),
                Text(
                  a.left == 0 ? 'No credits left' : 'Enough for ${_videos(a, a.left)}',
                  style: const TextStyle(color: white, fontSize: 14.5, fontWeight: FontWeight.w600, height: 1.3),
                ),
                const SizedBox(height: 2),
                if (monthly) ...[
                  Text('${_num(a.planLeft)} of ${_num(a.planTotal)} plan credits left', style: const TextStyle(color: dim, fontSize: 13)),
                  if (a.extraLeft > 0) Text('+ ${_num(a.extraLeft)} bought credits', style: const TextStyle(color: good, fontSize: 13, fontWeight: FontWeight.w700)),
                  Text(a.yearly ? 'Renews ${_date(a.renews)}' : 'Plan credits come back ${_date(a.renews)}', style: const TextStyle(color: dim, fontSize: 13)),
                ] else
                  const Text('Credits you buy never run out.', style: TextStyle(color: dim, fontSize: 13)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// The packs, bought like data bundles.
  Widget _packsSection(Account a) {
    final packs = _packs(a);
    if (packs.isEmpty) return const SizedBox.shrink();
    final base = (packs.first['price'] as num) / (packs.first['credits'] as num); // the smallest pack's price per credit
    Widget card(Map t) {
      final each = (t['price'] as num) / (t['credits'] as num), save = ((1 - each / base) * 100).round();
      return Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(22),
          onTap: () => _change({'action': 'pack', 'pack': t['id']}, 'Added ${t['credits']} credits (a test: nothing was paid)'),
          child: Ink(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
            decoration: _box(on: t['tag'] == 'Most popular'),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 8,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(t['name'], style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                          if (t['tag'] != null)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(color: gold, borderRadius: BorderRadius.circular(99)),
                              child: Text(t['tag'], style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: onGold)),
                            ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text('${t['credits']} credits · ${_videos(a, t['credits'])}', style: const TextStyle(fontSize: 13.5, color: soft)),
                      if (save > 0) Text('Save $save% per credit', style: const TextStyle(fontSize: 12.5, color: good, fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(99)),
                  child: Text(_money(a, t['price']), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: paper)),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _label('Buy credits'),
        for (final t in packs) ...[card(t), const SizedBox(height: 10)],
        Text(
          'Pay once, no subscription. Credits you buy never run out. Paying with ${a.config['payments']} is coming soon; for now, tapping a pack adds it free as a test.',
          style: const TextStyle(color: soft, fontSize: 13, height: 1.4),
        ),
      ],
    );
  }

  /// What takes credits, and what never does.
  Widget _costs(Account a) {
    final costs = [for (final c in a.config['costs'] ?? const []) c as Map];
    final free = [for (final f in a.config['free'] ?? const []) f as String];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _label('What uses credits'),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 14),
          decoration: _box(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final c in costs)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      Expanded(child: Text(c['label'], style: const TextStyle(fontSize: 14.5))),
                      Text('${c['credits']} credit${c['credits'] == 1 ? '' : 's'}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: gold)),
                    ],
                  ),
                ),
              if (free.isNotEmpty) ...[
                const Divider(color: rule, height: 20),
                Text('Always free: ${free.join(', ')}.', style: const TextStyle(color: soft, fontSize: 13.5, height: 1.4)),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _billingSwitch() => Container(
    padding: const EdgeInsets.all(3),
    decoration: BoxDecoration(color: paper, borderRadius: BorderRadius.circular(99), border: Border.all(color: rule)),
    child: Row(
      children: [
        for (final (label, value) in [('Monthly', false), ('Yearly', true)])
          Expanded(
            child: Semantics(
              button: true,
              selected: _yearly == value,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => setState(() => _yearlyPick = value),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  alignment: Alignment.center,
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  decoration: BoxDecoration(color: _yearly == value ? ink : null, borderRadius: BorderRadius.circular(99)),
                  child: Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _yearly == value ? paper : soft)),
                ),
              ),
            ),
          ),
      ],
    ),
  );

  /// The monthly plan, for businesses posting often. Everyone else pays as they go.
  Widget _business(Account a) {
    final monthlyPlans = [for (final p in a.plans) if ((p['price'] as num) > 0) p];
    if (monthlyPlans.isEmpty) return const SizedBox.shrink();
    final payg = a.plans.firstWhere((p) => (p['price'] as num) == 0, orElse: () => a.plans.first);
    String billing(Map plan) => _yearly && plan['yearly'] != null ? 'year' : 'month';
    bool on(Map plan) => plan['id'] == a.plan['id'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _label('For businesses posting every week'),
        for (final plan in monthlyPlans) ...[
          Container(
            padding: const EdgeInsets.all(16),
            decoration: _box(on: on(plan)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _price(a, plan),
                const SizedBox(height: 12),
                _billingSwitch(),
                const SizedBox(height: 8),
                for (final f in plan['features'] as List)
                  Padding(
                    padding: const EdgeInsets.only(top: 5),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Padding(padding: EdgeInsets.only(top: 2), child: Icon(Icons.check_rounded, size: 16, color: good)),
                        const SizedBox(width: 8),
                        Expanded(child: Text(_feature(plan, f), style: const TextStyle(fontSize: 14, height: 1.4))),
                      ],
                    ),
                  ),
                const SizedBox(height: 14),
                on(plan) && billing(plan) == (a.yearly ? 'year' : 'month')
                    ? const OutlinedButton(onPressed: null, child: Text('Your plan'))
                    : FilledButton(
                        onPressed: () => _change(
                          {'action': 'plan', 'plan': plan['id'], 'billing': billing(plan)},
                          'Switched to ${plan['name']}, ${billing(plan) == 'year' ? 'yearly' : 'monthly'} (a test: nothing was paid)',
                        ),
                        child: Text(on(plan) ? 'Switch to ${billing(plan) == 'year' ? 'yearly' : 'monthly'}' : 'Try ${plan['name']}'),
                      ),
              ],
            ),
          ),
          const SizedBox(height: 6),
        ],
        if (a.plan['id'] != payg['id'])
          TextButton(
            onPressed: () => _change({'action': 'plan', 'plan': payg['id'], 'billing': 'month'}, 'Back to ${payg['name']}. Your bought credits stay.'),
            child: Text('Go back to ${payg['name']}'),
          ),
      ],
    );
  }

  Widget _price(Account a, Map plan) {
    final price = plan['price'] as num, year = _yearly ? plan['yearly'] as num? : null;
    final credits = (year != null ? plan['yearlyCredits'] ?? plan['credits'] * 12 : plan['credits']) as num;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(plan['name'], style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
            Text(_money(a, year ?? price), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
            Text(year != null ? ' /year' : ' /month', style: const TextStyle(color: soft, fontSize: 13)),
          ],
        ),
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            '${_money(a, (year ?? price) / credits)} per credit'
            '${year != null && price * 12 > year ? ' · you save ${_money(a, price * 12 - year)} a year' : ''}',
            style: const TextStyle(color: good, fontSize: 13, fontWeight: FontWeight.w600),
          ),
        ),
      ],
    );
  }

  /// A plan's line, with the whole year's credits when Yearly is picked.
  String _feature(Map plan, String f) => _yearly && plan['yearly'] != null && f.contains('credits every month')
      ? '${_num(plan['yearlyCredits'] ?? plan['credits'] * 12)} credits for the year, use them any time'
      : f;

  static const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  String _date(DateTime d) => '${d.day} ${_months[d.month - 1]} ${d.year}';

  /// 1500 -> GHS 1,500; 1.25 -> GHS 1.25 (the app font has no ₵ sign)
  String _money(Account a, num v) => '${a.config['currencySymbol'] ?? ''}${_num(v)}';

  /// 1440 -> 1,440; 12.5 -> 12.50
  String _num(num v) {
    final [whole, ...cents] = (v == v.roundToDouble() ? '${v.round()}' : v.toStringAsFixed(2)).split('.');
    return [whole.replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (m) => '${m[1]},'), ...cents].join('.');
  }
}
