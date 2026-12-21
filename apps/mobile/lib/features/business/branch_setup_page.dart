import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../shared/unsaved_guard.dart';
import '../../shared/map_picker.dart';
import '../../shared/working_hours_editor.dart';
import '../../core/theme/app_theme.dart';

/// One branch for a business that was just created: where it is, and when it
/// opens. The coordinates come from the phone's own fix, so the branch lands on
/// the map without a map plugin.
class BranchSetupPage extends ConsumerStatefulWidget {
  const BranchSetupPage({
    super.key,
    required this.businessId,
    this.initialLat,
    this.initialLng,
    this.branch,
    this.popOnSave = false,
  });

  final String businessId;

  /// The branch being changed. Null means a new one: the same form fills in for
  /// both, so an owner never learns two different screens for one job.
  final Map<String, dynamic>? branch;

  bool get editing => branch != null;

  /// Opened from the branch list rather than from signup: saving goes back to
  /// the list, which then shows what was just typed.
  final bool popOnSave;

  /// The pin the owner already dropped on the business address in signup: the
  /// first branch opens the map on it instead of starting from nothing.
  final double? initialLat;
  final double? initialLng;

  @override
  ConsumerState<BranchSetupPage> createState() => _BranchSetupPageState();
}

class _BranchSetupPageState extends ConsumerState<BranchSetupPage> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _governorate = TextEditingController(text: 'الدقهلية');
  final _address = TextEditingController();
  final _city = TextEditingController();
  final _area = TextEditingController();

  double? _lat;
  double? _lng;

  @override
  void initState() {
    super.initState();
    final existing = widget.branch;
    _lat = widget.initialLat;
    _lng = widget.initialLng;
    if (existing != null) {
      _name.text = '${existing['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim();
      _phone.text = '${existing['phone'] ?? ''}'.trim();
      final gov = '${existing['governorate'] ?? ''}'.trim();
      if (gov.isNotEmpty) _governorate.text = gov;
      _address.text = '${existing['addressLine'] ?? ''}'.trim();
      final city = '${existing['city'] ?? ''}'.trim();
      if (city.isNotEmpty) _city.text = city;
      _area.text = '${existing['area'] ?? ''}'.trim();
      final lat = existing['lat'];
      final lng = existing['lng'];
      if (lat is num && lng is num) {
        _lat = lat.toDouble();
        _lng = lng.toDouble();
      }
    }
  }
  bool _busy = false;
  String? _error;

  final _hours = WorkingHoursController();

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _governorate.dispose();
    _address.dispose();
    _city.dispose();
    _area.dispose();
    super.dispose();
  }

  Future<void> _pickOnMap() async {
    final point = await Navigator.of(context).push<({double lat, double lng})>(
      MaterialPageRoute(builder: (_) => MapPickerPage(initialLat: _lat, initialLng: _lng)),
    );
    if (point == null || !mounted) return;
    setState(() {
      _lat = point.lat;
      _lng = point.lng;
      _error = null;
    });
  }

  Future<void> _save() async {
    if (!widget.editing && (_lat == null || _lng == null)) {
      setState(() => _error = 'اختار مكانك على الخريطة الأول.');
      return;
    }
    if (_name.text.trim().isEmpty || _phone.text.trim().isEmpty || _address.text.trim().isEmpty || _city.text.trim().isEmpty) {
      setState(() => _error = 'اكتب عنوان الفرع والمدينة.');
      return;
    }
    final existing = widget.branch;
    if (existing != null) {
      setState(() {
        _busy = true;
        _error = null;
      });
      try {
        final api = ref.read(apiClientProvider);
        await api.updateBranch('${existing['id']}', {
          'nameAr': _name.text.trim(),
          'phone': _phone.text.trim(),
          'governorate': _governorate.text.trim(),
          'addressLine': _address.text.trim(),
          'city': _city.text.trim(),
          'area': _area.text.trim(),
          if (_lat != null) 'lat': _lat,
          if (_lng != null) 'lng': _lng,
        });
        if (mounted) context.pop(true);
      } catch (e) {
        if (mounted) {
          setState(() => _error = e is ApiError ? e.message : 'مقدرناش نحفظ الفرع. جرب تاني.');
        }
      } finally {
        if (mounted) setState(() => _busy = false);
      }
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final branch = await api.createBranch(
        widget.businessId,
        nameAr: _name.text.trim(),
        phone: _phone.text.trim(),
        governorate: _governorate.text.trim(),
        lat: _lat!,
        lng: _lng!,
        addressLine: _address.text.trim(),
        city: _city.text.trim(),
        area: _area.text.trim(),
      );
      final branchId = '${branch['id']}';
      await api.setWorkingHours(branchId, _hours.toJson());
      if (!mounted) return;
      if (widget.popOnSave) {
        context.pop(true);
      } else {
        context.go('/');
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e is ApiError ? e.message : 'مقدرناش نحفظ الفرع. جرب تاني.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return UnsavedGuard(
      // Only what the person typed counts: the governorate and city start
      // filled, and an untouched form leaves without a question.
      hasChanges: () =>
          _name.text.trim().isNotEmpty ||
          _phone.text.trim().isNotEmpty ||
          _address.text.trim().isNotEmpty ||
          _area.text.trim().isNotEmpty,
      child: Scaffold(
        appBar: AppBar(title: Text(widget.editing ? 'تعديل الفرع' : 'إضافة فرع')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 28),
        children: [
          // The code is the branch's public face: the owner prints it and puts
          // it on the counter, so it belongs on the branch screen itself and not
          // only behind an icon in the list.
          if (widget.editing)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: OutlinedButton.icon(
                onPressed: () => context.push('/business/qr', extra: {
                  'branchId': '${widget.branch?['id'] ?? ''}',
                  'branchName': _name.text.trim(),
                }),
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                icon: const Icon(Icons.qr_code_2, size: 18),
                label: const Text('كود الفرع'),
              ),
            ),
          Text('اسم الفرع', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          TextField(controller: _name),
          const SizedBox(height: 12),
          Text('رقم تليفون الفرع', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          TextField(controller: _phone, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr),
          const SizedBox(height: 12),
          Text('المحافظة', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          TextField(controller: _governorate),
          const SizedBox(height: 12),
          Text('العنوان', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          TextField(controller: _address, decoration: const InputDecoration(hintText: 'اكتب العنوان بإيدك')),
          const SizedBox(height: 12),
          Text('المدينة', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          // بلقاس is a suggestion, not a value: it sits as a hint and the field
          // starts empty, so a centre elsewhere does not delete it first.
          TextField(controller: _city, decoration: const InputDecoration(hintText: 'بلقاس')),
          const SizedBox(height: 12),
          Text('المنطقة', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          TextField(controller: _area),
          const SizedBox(height: 12),
          // One location field, set from the map. The typed العنوان above is
          // what shows on the card; this is the pin behind it.
          Text('الموقع على الخريطة', style: TextStyle(fontSize: 13, color: kMuted)),
          const SizedBox(height: 6),
          OutlinedButton.icon(
            onPressed: _pickOnMap,
            icon: const Icon(Icons.place_outlined, size: 18),
            label: const Text('اختار من الخريطة'),
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          ),
          if (_lat != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'الموقع اتحدد: ${_lat!.toStringAsFixed(5)}, ${_lng!.toStringAsFixed(5)}',
                textDirection: TextDirection.rtl,
                style: TextStyle(fontSize: 12, color: kGold),
              ),
            ),
          // Hours are set on their own screen; changing a phone number must not
          // quietly rewrite them, so the editor is only here when adding.
          if (!widget.editing) ...[
            const Divider(height: 32),
            const Text('ساعات العمل', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            WorkingHoursEditor(controller: _hours),
          ],
          const SizedBox(height: 18),
          FilledButton(
            onPressed: _busy ? null : _save,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: const Text('حفظ الفرع'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: kError)),
          ],
        ],
      ),
      ),
    );
  }
}
