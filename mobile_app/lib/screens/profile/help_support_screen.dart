import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';

class HelpSupportScreen extends StatelessWidget {
  const HelpSupportScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.watch<LocaleProvider>();
    final secondaryColor = Theme.of(context).colorScheme.onSurfaceVariant;

    final faqs = [
      (
        l10n.tr('كيف يعمل نظام درب للخدمات؟', 'How does DARB work?'),
        l10n.tr(
          'يمكن لأي مستخدم طلب أي خدمة تقنية أو ميدانية ليصل طلبه فوراً إلى جميع المتخصصين في نفس القسم، أو التصفح واختيار خدمة جاهزة مباشرة.',
          'Any user can broadcast a request to all specialists in the matching category or request a listed service directly.',
        ),
      ),
      (
        l10n.tr('هل يحتجز التطبيق مبالغ أو عمولات وسيطة (Escrow)؟', 'Does DARB hold escrow or take 15% commissions?'),
        l10n.tr(
          'لا. الاتفاق المالي والدفع يتم مباشرة بين طالب الخدمة ومقدم الخدمة بعد المعاينة أو الإنجاز. يعتمد درب على باقات اشتراك شهرية عادلة للمزودين وإعلانات ترويجية.',
          'No. Payment happens directly between customer and provider. DARB sustains via affordable monthly provider subscriptions and promoted ads.',
        ),
      ),
      (
        l10n.tr('لماذا تتطلب بعض الأقسام توثيق الهوية (KYC)؟', 'Why do sensitive categories require KYC?'),
        l10n.tr(
          'حماية للمستخدمين في الخدمات الطبية والقانونية والهندسية، يشترط مراجعة الهوية والمؤهل من الإدارة قبل السماح بالنشر أو التقديم.',
          'To protect users in medical, legal, and engineering fields, admin KYC review is strictly required before publishing or applying.',
        ),
      ),
      (
        l10n.tr('ماذا أفعل إذا تأخر مقدم الخدمة أو حدث خلاف؟', 'What if a dispute arises during a request?'),
        l10n.tr(
          'يمكنك استخدام زر "رفع بلاغ / نزاع" من صفحة تفاصيل الطلب لتقوم إدارة المنصة بمراجعة المحادثات وحل الإشكال.',
          'Use the "Raise Dispute" button inside Request Details so the platform admin team can review and resolve the issue.',
        ),
      ),
    ];

    return Scaffold(
      appBar: AppBar(title: Text(l10n.tr('المساعدة والدعم الفني', 'Help & Support'))),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DarbCard(
            child: Row(
              children: [
                CircleAvatar(
                  backgroundColor: AppTheme.yemeniGreen.withValues(alpha: 0.12),
                  child: const Icon(Icons.security_outlined, color: AppTheme.yemeniGreen),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l10n.tr('مركز الأمان والثقة في درب', 'DARB Trust & Safety Center'),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        l10n.tr(
                          'تشفير محادثات AES-256، تحقق عبر البريد OTP ومصادقة ثنائية TOTP.',
                          'AES-256 encrypted chats, real Email OTP verification, and optional TOTP MFA.',
                        ),
                        style: TextStyle(fontSize: 12, color: secondaryColor),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Text(
            l10n.tr('الأسئلة الشائعة', 'Frequently Asked Questions'),
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
          const SizedBox(height: 10),
          ...faqs.map((faq) => DarbCard(
                padding: EdgeInsets.zero,
                child: ExpansionTile(
                  title: Text(faq.$1, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  children: [
                    Text(faq.$2, style: TextStyle(color: secondaryColor, fontSize: 13)),
                  ],
                ),
              )),
        ],
      ),
    );
  }
}
