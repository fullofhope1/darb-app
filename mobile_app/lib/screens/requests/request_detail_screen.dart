import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../services/provider_profile_screen.dart';
import 'chat_screen.dart';

class RequestDetailScreen extends StatefulWidget {
  final int requestId;

  const RequestDetailScreen({super.key, required this.requestId});

  @override
  State<RequestDetailScreen> createState() => _RequestDetailScreenState();
}

class _RequestDetailScreenState extends State<RequestDetailScreen> {
  late Future<ServiceRequestModel> _future;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = context.read<MarketplaceProvider>().getRequestDetails(widget.requestId);
  }

  void _showSubmitWorkDialog(ServiceRequestModel req, LocaleProvider l10n) {
    final noteCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.tr('تسليم العمل للعميل', 'Submit Completed Work')),
        content: TextField(
          controller: noteCtrl,
          maxLines: 3,
          decoration: InputDecoration(
            labelText: l10n.tr('ملاحظات الإنجاز والتسليم', 'Delivery Note / Summary'),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: () async {
              final ok = await context.read<MarketplaceProvider>().updateRequestStatus(
                    req.id,
                    'submitted',
                    deliveryNote: noteCtrl.text.trim(),
                  );
              if (!ctx.mounted) return;
              Navigator.pop(ctx);
              if (ok && mounted) setState(_reload);
            },
            child: Text(l10n.tr('تأكيد التسليم', 'Submit Delivery')),
          ),
        ],
      ),
    );
  }

  void _showMakeOfferDialog(ServiceRequestModel req, LocaleProvider l10n) {
    final priceCtrl = TextEditingController(text: req.budget > 0 ? req.budget.toInt().toString() : '');
    final durationCtrl = TextEditingController(text: l10n.tr('خلال 24 ساعة', 'Within 24 hours'));
    final msgCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.tr('تقديم عرض سعر وزمن', 'Submit Offer')),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: priceCtrl,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: l10n.tr('السعر المقترح (${req.currency})', 'Proposed Price (${req.currency})')),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: durationCtrl,
                decoration: InputDecoration(labelText: l10n.tr('المدة المتوقعة للتنفيذ', 'Estimated Duration')),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: msgCtrl,
                maxLines: 3,
                decoration: InputDecoration(labelText: l10n.tr('تفاصيل العرض', 'Offer Message')),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
          FilledButton(
            onPressed: () async {
              final price = double.tryParse(priceCtrl.text.trim()) ?? 0;
              final msgErr = InputValidator.validateRequired(msgCtrl.text, l10n.tr('رسالة العرض', 'Message'));
              if (price <= 0 || msgErr != null) {
                ScaffoldMessenger.of(ctx).showSnackBar(
                  SnackBar(content: Text(msgErr ?? l10n.tr('أدخل سعراً صحيحاً', 'Enter valid price'))),
                );
                return;
              }
              final mp = context.read<MarketplaceProvider>();
              final messenger = ScaffoldMessenger.of(context);
              final ok = await mp.submitOffer(
                requestId: req.id,
                price: price,
                currency: req.currency,
                durationLabel: durationCtrl.text.trim(),
                message: msgCtrl.text.trim(),
              );
              if (!ctx.mounted) return;
              Navigator.pop(ctx);
              if (ok && mounted) {
                setState(_reload);
                messenger.showSnackBar(SnackBar(content: Text(l10n.tr('تم إرسال عرضك بنجاح!', 'Offer submitted!'))));
              } else {
                messenger.showSnackBar(SnackBar(content: Text(mp.errorMessage ?? 'Error')));
              }
            },
            child: Text(l10n.tr('إرسال العرض', 'Send Offer')),
          ),
        ],
      ),
    );
  }

  void _showReviewDialog(ServiceRequestModel req, LocaleProvider l10n) {
    int rating = 5;
    final commentCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(l10n.tr('تقييم مقدم الخدمة', 'Rate Provider')),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  5,
                  (i) => IconButton(
                    icon: Icon(i < rating ? Icons.star : Icons.star_border, color: AppTheme.starColor),
                    onPressed: () => setDlgState(() => rating = i + 1),
                  ),
                ),
              ),
              TextField(
                controller: commentCtrl,
                maxLines: 3,
                decoration: InputDecoration(labelText: l10n.tr('تعليقك', 'Your Review')),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
            FilledButton(
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(context);
                final ok = await context.read<MarketplaceProvider>().submitReview(
                      requestId: req.id,
                      rating: rating,
                      comment: commentCtrl.text.trim(),
                    );
                if (!ctx.mounted) return;
                Navigator.pop(ctx);
                if (ok && mounted) {
                  setState(_reload);
                  messenger.showSnackBar(SnackBar(content: Text(l10n.tr('تم إرسال التقييم.', 'Review submitted.'))));
                }
              },
              child: Text(l10n.tr('إرسال', 'Submit')),
            ),
          ],
        ),
      ),
    );
  }

  void _showDisputeDialog(ServiceRequestModel req, LocaleProvider l10n) {
    String reason = 'delay';
    final descCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text(l10n.tr('رفع بلاغ أو نزاع للإدارة', 'Raise Support Dispute')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: reason,
                  decoration: InputDecoration(labelText: l10n.tr('سبب النزاع', 'Reason')),
                  items: [
                    DropdownMenuItem(value: 'delay', child: Text(l10n.tr('تأخير في التنفيذ', 'Execution Delay'))),
                    DropdownMenuItem(value: 'quality', child: Text(l10n.tr('جودة غير مطابقة', 'Quality Mismatch'))),
                    DropdownMenuItem(value: 'conduct', child: Text(l10n.tr('سلوك غير مهني', 'Unprofessional Conduct'))),
                    DropdownMenuItem(value: 'other', child: Text(l10n.tr('أخرى', 'Other'))),
                  ],
                  onChanged: (v) {
                    if (v != null) setDlgState(() => reason = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  maxLines: 3,
                  decoration: InputDecoration(labelText: l10n.tr('شرح المشكلة بالتفصيل', 'Describe the issue')),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.tr('إلغاء', 'Cancel'))),
            FilledButton(
              onPressed: () async {
                final err = InputValidator.validateRequired(descCtrl.text, l10n.tr('الوصف', 'Description'));
                if (err != null) {
                  ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(err)));
                  return;
                }
                final mp = context.read<MarketplaceProvider>();
                final messenger = ScaffoldMessenger.of(context);
                final ok = await mp.raiseDispute(
                  requestId: req.id,
                  reason: reason,
                  description: descCtrl.text.trim(),
                );
                if (!ctx.mounted) return;
                Navigator.pop(ctx);
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(
                      ok
                          ? l10n.tr('تم رفع النزاع للإدارة للمراجعة.', 'Dispute filed with admin team.')
                          : (mp.errorMessage ?? 'Error'),
                    ),
                  ),
                );
              },
              child: Text(l10n.tr('إرسال البلاغ', 'Submit Dispute')),
            ),
          ],
        ),
      ),
    );
  }

  int _timelineStepIndex(String status) {
    switch (status) {
      case 'open':
        return 0;
      case 'accepted':
      case 'in_progress':
        return 1;
      case 'submitted':
        return 2;
      case 'completed':
        return 3;
      default:
        return 0;
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final mp = context.read<MarketplaceProvider>();
    final l10n = context.watch<LocaleProvider>();
    final secondaryColor = Theme.of(context).colorScheme.onSurfaceVariant;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.tr('تفاصيل الطلب والعروض', 'Request Details & Tracking'))),
      body: FutureBuilder<ServiceRequestModel>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(16),
              children: const [DarbSkeletonCard(), DarbSkeletonCard()],
            );
          }
          if (snapshot.hasError || !snapshot.hasData) {
            return DarbErrorState(
              message: '${snapshot.error}',
              retryLabel: l10n.tr('إعادة المحاولة', 'Retry'),
              onRetry: () => setState(_reload),
            );
          }

          final req = snapshot.data!;
          final isRequester = user?.id == req.requesterId;
          final isAssignedProvider = user?.id == req.assignedProviderId;
          final isParticipant = isRequester || isAssignedProvider;
          final alreadyOffered = req.offers.any((o) => o.providerId == user?.id);
          final canApplyAsProvider = !isRequester && (user?.isProvider == true) && req.status == 'open' && !alreadyOffered;
          final step = _timelineStepIndex(req.status);

          final timelineLabels = [
            l10n.tr('مفتوح للعروض', 'Open'),
            l10n.tr('قيد التنفيذ', 'In Progress'),
            l10n.tr('تم التسليم', 'Submitted'),
            l10n.tr('مكتمل', 'Completed'),
          ];

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // 4-step Order Tracking Timeline (#37)
              DarbCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.tr('تتبع حالة الطلب', 'Order Progress Timeline'),
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: List.generate(4, (idx) {
                        final done = idx <= step && req.status != 'cancelled';
                        return Expanded(
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  if (idx > 0)
                                    Expanded(
                                      child: Container(
                                        height: 2,
                                        color: idx <= step ? AppTheme.yemeniGreen : Colors.grey.shade300,
                                      ),
                                    ),
                                  CircleAvatar(
                                    radius: 12,
                                    backgroundColor: done ? AppTheme.yemeniGreen : Colors.grey.shade300,
                                    child: Icon(
                                      done ? Icons.check : Icons.circle,
                                      size: done ? 14 : 8,
                                      color: Colors.white,
                                    ),
                                  ),
                                  if (idx < 3)
                                    Expanded(
                                      child: Container(
                                        height: 2,
                                        color: idx < step ? AppTheme.yemeniGreen : Colors.grey.shade300,
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Text(
                                timelineLabels[idx],
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: done ? FontWeight.w700 : FontWeight.w400,
                                ),
                              ),
                            ],
                          ),
                        );
                      }),
                    ),
                  ],
                ),
              ),

              DarbCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        DarbStatusChip(
                          label: l10n.isArabic ? req.categoryName : req.categoryNameEn,
                          color: AppTheme.yemeniGreen,
                        ),
                        DarbStatusChip(
                          label: req.deliveryMode == 'remote'
                              ? l10n.tr('عن بُعد (أونلاين)', 'Remote (Online)')
                              : (req.governorate.isNotEmpty ? '${req.governorate} • ${req.district}' : req.city),
                          color: req.deliveryMode == 'remote' ? Colors.teal : AppTheme.darbGold,
                          icon: req.deliveryMode == 'remote' ? Icons.public : Icons.location_on_outlined,
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(req.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 8),
                    Text(req.details),
                    const Divider(height: 22),
                    if (req.deliveryMode != 'remote')
                      Text('${l10n.tr('العنوان', 'Address')}: ${req.address}', style: TextStyle(color: secondaryColor)),
                    Text(
                      '${l10n.tr('الموعد', 'Preferred Date')}: ${req.preferredDate}${req.bookingSlot.isNotEmpty ? ' • ${req.bookingSlot}' : ''}',
                      style: TextStyle(color: secondaryColor),
                    ),
                    if (req.agreedPrice > 0) ...[
                      const SizedBox(height: 6),
                      Text(
                        '${l10n.tr('المتفق عليه مباشرة (بدون حجز مبلغ)', 'Direct Agreement (Zero Escrow)')}: ${req.agreedPrice.toInt()} ${req.currency} • ${req.agreedDuration}',
                        style: const TextStyle(fontWeight: FontWeight.w700, color: AppTheme.yemeniGreen),
                      ),
                    ],
                    if (req.deliveryNote.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppTheme.yemeniGreen.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text('${l10n.tr('ملاحظة تسليم المزود', 'Provider Delivery Note')}: ${req.deliveryNote}'),
                      ),
                    ],
                    const SizedBox(height: 14),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (isParticipant && req.assignedProviderId != null)
                          FilledButton.icon(
                            onPressed: () => Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => ChatScreen(requestId: req.id, title: req.title)),
                            ),
                            icon: const Icon(Icons.chat_outlined),
                            label: Text(l10n.tr('فتح المحادثة والموقع', 'Open Chat & GPS')),
                          ),
                        if (canApplyAsProvider)
                          FilledButton.icon(
                            onPressed: () => _showMakeOfferDialog(req, l10n),
                            icon: const Icon(Icons.local_offer_outlined),
                            label: Text(l10n.tr('تقديم عرض الآن', 'Submit Offer')),
                          )
                        else if (!isRequester && alreadyOffered && req.status == 'open')
                          DarbStatusChip(
                            label: l10n.tr('تم تقديم عرضك', 'Offer Submitted'),
                            color: AppTheme.darbGold,
                          ),
                        if (isRequester && req.status == 'open')
                          OutlinedButton.icon(
                            onPressed: () async {
                              final reasonCtrl = TextEditingController();
                              final confirm = await showDialog<bool>(
                                context: context,
                                builder: (ctx) => AlertDialog(
                                  title: Text(l10n.tr('تأكيد إلغاء الطلب', 'Cancel Request?')),
                                  content: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(l10n.tr('هل تريد بالتأكيد إلغاء هذا الطلب؟', 'Are you sure you want to cancel this request?')),
                                      const SizedBox(height: 10),
                                      TextField(
                                        controller: reasonCtrl,
                                        decoration: InputDecoration(labelText: l10n.tr('سبب الإلغاء (اختياري)', 'Cancel Reason (optional)')),
                                      ),
                                    ],
                                  ),
                                  actions: [
                                    TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.tr('تراجع', 'No'))),
                                    FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.tr('نعم، إلغاء', 'Yes, Cancel'))),
                                  ],
                                ),
                              );
                              if (confirm == true) {
                                final ok = await mp.updateRequestStatus(
                                  req.id,
                                  'cancelled',
                                  cancelReason: reasonCtrl.text.trim(),
                                );
                                if (ok && mounted) setState(_reload);
                              }
                            },
                            icon: const Icon(Icons.cancel_outlined, color: AppTheme.errorColor),
                            label: Text(l10n.tr('إلغاء الطلب', 'Cancel Request')),
                          ),
                        if (isRequester && (req.status == 'in_progress' || req.status == 'accepted'))
                          OutlinedButton.icon(
                            onPressed: () async {
                              final messenger = ScaffoldMessenger.of(context);
                              final reasonCtrl = TextEditingController();
                              final okReopen = await showDialog<bool>(
                                context: context,
                                builder: (ctx) => AlertDialog(
                                  title: Text(l10n.tr('إعادة فتح الطلب للآخرين', 'Reopen Request')),
                                  content: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        l10n.tr(
                                          'في حال تأخر المزود أو عدم حضوره، يمكنك إعادة فتح الطلب لتلقي عروض جديدة.',
                                          'If the provider missed the schedule, reopen the request to receive new offers.',
                                        ),
                                        style: const TextStyle(fontSize: 12),
                                      ),
                                      const SizedBox(height: 10),
                                      TextField(
                                        controller: reasonCtrl,
                                        decoration: InputDecoration(labelText: l10n.tr('السبب', 'Reason')),
                                      ),
                                    ],
                                  ),
                                  actions: [
                                    TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.tr('تراجع', 'Cancel'))),
                                    FilledButton(
                                      onPressed: () => Navigator.pop(ctx, reasonCtrl.text.trim().length >= 4),
                                      child: Text(l10n.tr('إعادة الفتح', 'Reopen')),
                                    ),
                                  ],
                                ),
                              );
                              if (okReopen == true) {
                                final ok = await mp.reopenRequest(req.id, reasonCtrl.text.trim());
                                if (!mounted) return;
                                if (ok) setState(_reload);
                                messenger.showSnackBar(
                                  SnackBar(
                                    content: Text(ok
                                        ? l10n.tr('تم إعادة فتح الطلب لاستقبال عروض جديدة.', 'Request reopened.')
                                        : (mp.errorMessage ?? 'Error')),
                                  ),
                                );
                              }
                            },
                            icon: const Icon(Icons.restart_alt_outlined, color: AppTheme.darbGold),
                            label: Text(l10n.tr('إعادة فتح الطلب', 'Reopen')),
                          ),
                        if (isAssignedProvider && (req.status == 'in_progress' || req.status == 'accepted'))
                          FilledButton.tonalIcon(
                            onPressed: () => _showSubmitWorkDialog(req, l10n),
                            icon: const Icon(Icons.task_alt_outlined),
                            label: Text(l10n.tr('تسليم العمل للعميل', 'Submit Work')),
                          ),
                        if (isRequester && (req.status == 'submitted' || req.status == 'in_progress'))
                          FilledButton.icon(
                            onPressed: () async {
                              final ok = await mp.updateRequestStatus(req.id, 'completed');
                              if (ok && mounted) setState(_reload);
                            },
                            icon: const Icon(Icons.verified_outlined),
                            label: Text(l10n.tr('اعتماد الإنجاز (مكتمل)', 'Approve Delivery')),
                          ),
                        if (isRequester && req.status == 'completed' && !req.hasReview)
                          OutlinedButton.icon(
                            onPressed: () => _showReviewDialog(req, l10n),
                            icon: const Icon(Icons.star_outline),
                            label: Text(l10n.tr('تقييم المزود', 'Rate Provider')),
                          ),
                        if (isParticipant && req.assignedProviderId != null && req.status != 'cancelled')
                          OutlinedButton.icon(
                            onPressed: () => _showDisputeDialog(req, l10n),
                            icon: const Icon(Icons.flag_outlined, color: AppTheme.errorColor),
                            label: Text(l10n.tr('رفع بلاغ / نزاع', 'Raise Dispute')),
                          ),
                      ],
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 8),
              Text(
                '${l10n.tr('عروض المتخصصين', 'Specialist Offers')} (${req.offers.length})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              if (req.offers.isEmpty)
                DarbEmptyState(
                  icon: Icons.inbox_outlined,
                  title: l10n.tr('لا توجد عروض مقدمة بعد. ستصلك إشعارات فور تقديم المتخصصين.', 'No offers yet.'),
                )
              else
                ...req.offers.map((offer) => DarbCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              InkWell(
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => ProviderProfileScreen(providerId: offer.providerId)),
                                ),
                                child: Row(
                                  children: [
                                    Text(offer.providerName, style: const TextStyle(fontWeight: FontWeight.w700)),
                                    if (offer.providerHasBlueBadge) ...[
                                      const SizedBox(width: 4),
                                      const Icon(Icons.verified, size: 16, color: Colors.blue),
                                    ] else if (offer.providerVerified) ...[
                                      const SizedBox(width: 4),
                                      const Icon(Icons.verified_user, size: 15, color: AppTheme.yemeniGreen),
                                    ],
                                  ],
                                ),
                              ),
                              const Spacer(),
                              Text(
                                '${offer.price.toInt()} ${offer.currency} • ${offer.durationLabel}',
                                style: const TextStyle(fontWeight: FontWeight.w700, color: AppTheme.yemeniGreen),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${offer.providerSpecialty} • ${offer.providerCity} • تقييم ${offer.providerRating} • التزام ${offer.providerCommitmentScore}%',
                            style: TextStyle(fontSize: 12, color: secondaryColor),
                          ),
                          const SizedBox(height: 8),
                          Text(offer.message),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              if (isRequester)
                                OutlinedButton.icon(
                                  onPressed: () => Navigator.of(context).push(
                                    MaterialPageRoute(builder: (_) => ChatScreen(requestId: req.id, title: req.title)),
                                  ),
                                  icon: const Icon(Icons.chat_bubble_outline, size: 16),
                                  label: Text(l10n.tr('دردشة', 'Chat')),
                                ),
                              const Spacer(),
                              if (isRequester && req.status == 'open' && offer.status == 'pending')
                                FilledButton.icon(
                                  onPressed: () async {
                                    final messenger = ScaffoldMessenger.of(context);
                                    final ok = await mp.acceptOffer(requestId: req.id, offerId: offer.id);
                                    if (!mounted) return;
                                    if (ok) setState(_reload);
                                    messenger.showSnackBar(
                                      SnackBar(
                                        content: Text(ok ? l10n.tr('تم اختيار المزود وبدء التنفيذ!', 'Offer accepted!') : 'Error'),
                                      ),
                                    );
                                  },
                                  icon: const Icon(Icons.handshake_outlined),
                                  label: Text(l10n.tr('اختيار هذا المزود', 'Accept Offer')),
                                )
                              else if (offer.status == 'accepted')
                                DarbStatusChip(
                                  label: l10n.tr('العرض المقبول', 'Accepted'),
                                  color: AppTheme.successColor,
                                  icon: Icons.check_circle_outline,
                                ),
                            ],
                          ),
                        ],
                      ),
                    )),
            ],
          );
        },
      ),
    );
  }
}
