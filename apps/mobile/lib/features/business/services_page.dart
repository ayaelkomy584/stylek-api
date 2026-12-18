import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../shared/unsaved_guard.dart';
import '../../core/l10n/bidi.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';

/// The services and prices of one branch, as its owner sets them.
///
/// A salon that has no services cannot be booked at all, so this screen is the
/// owner's first job: add a service with a price and a duration, edit it, and
/// stop it without deleting the history behind it.
class ServicesPage extends ConsumerStatefulWidget {
  const ServicesPage({super.key, required this.branchId, this.branchName = ''});

  final String branchId;
  final String branchName;

  @override
  ConsumerState<ServicesPage> createState() => _ServicesPageState();
}

class _ServicesPageState extends ConsumerState<ServicesPage> {
  List<dynamic> _rows = const [];
  String? _error;
  bool _loading = true;
  late String _branchId = widget.branchId;
  late String _branchName = widget.branchName;
  bool _accepting = true;
  int? _cancelHours;
  bool _busyAccepting = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      // Opened without a branch (a deep link, or an owner with one branch):
      // fall back to the first branch the account owns.
      if (_branchId.isEmpty) {
        final all = await api.branches();
        if (all.isNotEmpty) {
          _branchId = '${(all.first as Map)['id']}';
          _branchName = '${(all.first as Map)['nameAr'] ?? ''}';
        }
      }
      if (_branchId.isEmpty) {
        if (mounted) setState(() => _error = 'الحاجة دي مش موجودة دلوقتي.');
        return;
      }
      // The public branch read is a convenience for two switches on this screen.
      // It answers 404 for a branch that is not public yet, and that alone used
      // to replace the whole list with «الحاجة دي مش موجودة دلوقتي.» even though
      // the services endpoint was answering fine.
      try {
        final branch = await api.branch(_branchId);
        if (mounted) {
          setState(() {
            _accepting = branch['acceptingBookings'] == true;
            final hours = branch['freeCancelHours'];
            _cancelHours = hours is num ? hours.toInt() : int.tryParse('$hours');
          });
        }
      } catch (_) {
        // The list below is the reason he opened this screen; the switches keep
        // their defaults and nothing is invented.
      }
      final rows = await api.ownerServices(_branchId);
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleAccepting(bool next) async {
    if (!next) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (_) => AlertDialog(
          content: const Text('الحجوزات هتقف والعملاء مش هيقدروا يحجزوا. متأكد؟'),
          actions: [
            TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
            FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('قفل الحجوزات')),
          ],
        ),
      );
      if (ok != true) return;
    }
    setState(() {
      _busyAccepting = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).setBranchAccepting(_branchId, next);
      if (mounted) {
        setState(() => _accepting = next);
        _say(next ? 'الحجوزات اتفتحت.' : 'الحجوزات اتقفلت.');
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busyAccepting = false);
    }
  }

  Future<void> _editCancelWindow() async {
    final controller = TextEditingController(
      text: _cancelHours == null ? '' : '$_cancelHours',
    );
    final saved = await showDialog<String?>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('الإلغاء قبل الميعاد'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: controller,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'الإلغاء قبل الميعاد', suffixText: 'ساعة'),
            ),
            const SizedBox(height: 8),
            Text('لو سيبتها فاضية، العميل يقدر يلغي في أي وقت.',
                style: TextStyle(fontSize: 12, color: kMuted)),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(context).pop(controller.text.trim()), child: const Text('حفظ')),
        ],
      ),
    );
    if (saved == null) return;
    final hours = saved.isEmpty ? null : int.tryParse(saved);
    try {
      await ref.read(apiClientProvider).setCancelWindowHours(_branchId, hours);
      if (mounted) {
        setState(() => _cancelHours = hours);
        _say('اتحفظت سياسة الإلغاء.');
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    }
  }

  Future<void> _add() async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _ServiceSheet(branchId: _branchId),
    );
    if (saved == true) {
      await _load();
      if (mounted) _say('الخدمة اتضافت.');
    }
  }

  Future<void> _edit(Map<String, dynamic> row) async {
    final saved = await showDialog<Object?>(
      context: context,
      builder: (_) => _ServiceSheet(branchId: _branchId, row: row),
    );
    if (saved == null || saved == false) return;
    await _load();
    if (!mounted) return;
    _say(saved == 'deleted' ? 'اتحذف.' : 'اتحفظ التعديل.');
  }

  void _say(String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الخدمات والأسعار')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              children: [
                if (_branchName.isNotEmpty) _branchHeader(),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Text(_error!, style: TextStyle(color: kError)),
                  ),
                Card(
                  child: SwitchListTile(
                    title: const Text('استقبال الحجوزات'),
                    subtitle: Text(_accepting ? 'متاح' : 'مقفول',
                        style: TextStyle(
                          fontSize: 12,
                          color: _accepting ? kGold : kMutedFaint,
                        )),
                    value: _accepting,
                    activeColor: kCard,
                    activeTrackColor: kGoldFill,
                    inactiveThumbColor: kMutedFaint,
                    inactiveTrackColor: kTileEdge,
                    onChanged: _branchId.isEmpty || _busyAccepting ? null : _toggleAccepting,
                  ),
                ),
                // Hidden until the running API accepts the field: an owner must
                // never see a control that silently fails to save.
                if (kCancelWindowSupported) ...[
                  const SizedBox(height: 8),
                  Raised(
                    padding: EdgeInsets.zero,
                    onTap: _branchId.isEmpty ? null : _editCancelWindow,
                    child: ListTile(
                      leading: const Icon(Icons.timer_outlined),
                      title: const Text('الإلغاء قبل الميعاد'),
                      subtitle: const Text(
                        'لو سيبتها فاضية، العميل يقدر يلغي في أي وقت.',
                        style: TextStyle(fontSize: 11),
                      ),
                      trailing: Text(
                        _cancelHours == null ? '—' : '$_cancelHours ساعة',
                        style: TextStyle(fontSize: 13, color: kGold),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: _branchId.isEmpty ? null : _add,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('إضافة خدمة'),
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                ),
                const SizedBox(height: 14),
                if (_rows.isEmpty && _error == null)
                  Padding(
                    padding: const EdgeInsets.only(top: 40),
                    child: Text(
                      'لسه مفيش خدمات هنا. اضغط «إضافة خدمة» عشان تضيف أول خدمة.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, color: kMuted),
                    ),
                  ),
                for (final row in _rows) _tile((row as Map).cast<String, dynamic>()),
              ],
            ),
    );
  }

  /// The branch line. The demo badge sits on its own row so it never reads as
  /// part of the branch's name.
  Widget _branchHeader() {
    const mark = '[بيانات تجريبية]';
    final isDemo = _branchName.contains(mark);
    final clean = _branchName.replaceAll(mark, '').trim();
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Flexible(
            child: Text(clean,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 13, color: kMuted)),
          ),
          if (isDemo) ...[
            const SizedBox(width: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(
                color: kTile,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: kTileEdge),
              ),
              child: Text(mark, style: TextStyle(fontSize: 9, color: kMuted)),
            ),
          ],
          const Spacer(),
          PopupMenuButton<String>(
            enabled: !_busyAccepting,
            icon: const Icon(Icons.more_vert, size: 18),
            color: kCard,
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(),
            onSelected: (value) {
              if (value == 'delete') _deleteBranch();
            },
            itemBuilder: (_) => const [
              PopupMenuItem<String>(value: 'delete', child: Text('حذف الفرع')),
            ],
          ),
        ],
      ),
    );
  }

  /// Soft delete for the branch. A branch with bookings ahead is refused by the
  /// server and the owner is told what to do instead.
  Future<void> _deleteBranch() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        content: const Text('حذف الفرع نهائي؟ هيتشال من القايمة ومش هيظهر للعملاء تاني.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('حذف')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _busyAccepting = true);
    try {
      await ref.read(apiClientProvider).deleteBranch(_branchId);
      if (!mounted) return;
      _say('اتحذف.');
      Navigator.of(context).maybePop();
    } catch (e) {
      if (!mounted) return;
      final code = e is ApiError ? e.code : '';
      setState(() {
        _error = code == 'BRANCH_HAS_FUTURE_BOOKINGS'
            ? 'الفرع فيه حجوزات جاية. اقفل الحجوزات أو استنى لحد ما تخلص.'
            : arabicError(e);
      });
    } finally {
      if (mounted) setState(() => _busyAccepting = false);
    }
  }

  Widget _tile(Map<String, dynamic> row) {
    final active = row['isActive'] != false;
    final price = row['priceEgp'] == null ? '' : '${row['priceEgp']} جنيه';
    final minutes = row['durationMinutes'] == null ? '—' : '${row['durationMinutes']} دقيقة';
    return Card(
      child: ListTile(
        title: Text('${row['nameAr'] ?? ''}'),
        subtitle: Text(ltr('$price · $minutes'),
            style: TextStyle(fontSize: 12, color: kMuted)),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(active ? 'شغال' : 'موقوف',
                style: TextStyle(
                  fontSize: 12,
                  color: active ? kGold : kMutedFaint,
                )),
            const SizedBox(width: 4),
            const Icon(Icons.chevron_left, size: 18),
          ],
        ),
        onTap: () => _edit(row),
      ),
    );
  }
}

/// Add or edit one service. Returns true when the server saved it.
class _ServiceSheet extends ConsumerStatefulWidget {
  const _ServiceSheet({required this.branchId, this.row});

  final String branchId;
  final Map<String, dynamic>? row;

  @override
  ConsumerState<_ServiceSheet> createState() => _ServiceSheetState();
}

class _ServiceSheetState extends ConsumerState<_ServiceSheet> {
  late final TextEditingController _name =
      TextEditingController(text: '${widget.row?['nameAr'] ?? ''}');
  late final TextEditingController _price = TextEditingController(
      text: widget.row?['priceEgp'] == null ? '' : '${widget.row!['priceEgp']}');
  late final TextEditingController _minutes = TextEditingController(
      text: widget.row?['durationMinutes'] == null ? '' : '${widget.row!['durationMinutes']}');

  String? _error;
  final _nameFocus = FocusNode();
  final _priceFocus = FocusNode();
  final _minutesFocus = FocusNode();

  bool _busy = false;

  bool get _isNew => widget.row == null;
  bool get _active => widget.row?['isActive'] != false;

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    _minutes.dispose();
    _nameFocus.dispose();
    _priceFocus.dispose();
    _minutesFocus.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    final priceText = _price.text.trim();
    // A price is not required: the server accepts a service without one, and a
    // centre that prices by conversation should not be blocked by the app.
    final price = priceText.isEmpty ? null : double.tryParse(priceText);
    final minutes = int.tryParse(_minutes.text.trim());
    final nameMissing = name.isEmpty;
    final minutesMissing = minutes == null || minutes < 1;
    if (nameMissing || minutesMissing) {
      // Each line names the field it is about, and the field itself takes the
      // focus so it scrolls into view instead of leaving the person to hunt.
      setState(() => _error = nameMissing && minutesMissing
          ? 'اكتب اسم الخدمة والمدة.'
          : nameMissing
              ? 'اكتب اسم الخدمة.'
              : 'اكتب مدة الخدمة بالدقايق.');
      (nameMissing ? _nameFocus : _minutesFocus).requestFocus();
      return;
    }
    if (priceText.isNotEmpty && (price == null || price <= 0)) {
      setState(() => _error = 'السعر لازم يكون أكبر من صفر، أو سيب الخانة فاضية.');
      _priceFocus.requestFocus();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      if (_isNew) {
        await api.createService(widget.branchId,
            nameAr: name, priceEgp: price, durationMinutes: minutes);
      } else {
        await api.updateService('${widget.row!['id']}',
            nameAr: name, priceEgp: price, durationMinutes: minutes);
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = arabicError(e);
        });
      }
    }
  }

  /// Soft delete from inside the edit sheet, so a mis-tap on the row cannot
  /// start a delete.
  Future<void> _delete() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        content: const Text('حذف الخدمة نهائي؟ هتتشال من القايمة ومش هتظهر للعملاء تاني.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('حذف')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).deleteService('${widget.row!['id']}');
      if (mounted) Navigator.of(context).pop('deleted');
    } catch (e) {
      if (!mounted) return;
      final code = e is ApiError ? e.code : '';
      setState(() {
        _busy = false;
        _error = code == 'SERVICE_HAS_FUTURE_BOOKINGS'
            ? 'الخدمة فيها حجوزات جاية. أوقفها بدل ما تحذفها.'
            : arabicError(e);
      });
    }
  }

  Future<void> _toggleActive() async {
    final stop = _active;
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        content: Text(stop
            ? 'لو وقفت الخدمة مش هتظهر للعملاء. متأكد؟'
            : 'الخدمة هترجع تظهر للعملاء. متأكد؟'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(stop ? 'إيقاف' : 'تشغيل')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).updateService('${widget.row!['id']}', isActive: !_active);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = arabicError(e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return UnsavedGuard(
      // A dialog is dismissed by a back press too, and a half-typed service is
      // work. Compared against what was there when it opened, so an edit that
      // was not touched closes without a question.
      hasChanges: () =>
          _name.text != '${widget.row?['nameAr'] ?? ''}' ||
          _price.text != (widget.row?['priceEgp'] == null ? '' : '${widget.row!['priceEgp']}') ||
          _minutes.text != (widget.row?['durationMinutes'] == null ? '' : '${widget.row!['durationMinutes']}'),
      child: AlertDialog(
      title: Text(_isNew ? 'إضافة خدمة' : '${widget.row!['nameAr'] ?? ''}'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _name,
              focusNode: _nameFocus,
              decoration: const InputDecoration(labelText: 'اسم الخدمة'),
              textInputAction: TextInputAction.next,
            ),
            TextField(
              controller: _price,
              focusNode: _priceFocus,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))],
              decoration: const InputDecoration(labelText: 'السعر', suffixText: 'جنيه'),
            ),
            TextField(
              controller: _minutes,
              focusNode: _minutesFocus,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'المدة', suffixText: 'دقيقة'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: TextStyle(fontSize: 12, color: kError)),
            ],
          ],
        ),
      ),
      actions: [
        if (!_isNew)
          TextButton(
            onPressed: _busy ? null : _toggleActive,
            child: Text(_active ? 'إيقاف الخدمة' : 'تشغيل الخدمة'),
          ),
        if (!_isNew)
          TextButton(
            onPressed: _busy ? null : _delete,
            child: const Text('حذف الخدمة'),
          ),
        TextButton(onPressed: _busy ? null : () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
        FilledButton(onPressed: _busy ? null : _save, child: const Text('حفظ')),
      ],
      ),
    );
  }
}
