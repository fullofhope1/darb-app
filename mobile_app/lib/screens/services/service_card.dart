import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/darb_widgets.dart';
import '../requests/create_request_sheet.dart';
import 'provider_profile_screen.dart';

class DarbServiceCard extends StatelessWidget {
  final ServiceModel service;

  const DarbServiceCard({super.key, required this.service});

  @override
  Widget build(BuildContext context) {
    final l10n = context.watch<LocaleProvider>();
    final theme = Theme.of(context);
    final secondaryColor = theme.colorScheme.onSurfaceVariant;

    return DarbCard(
      margin: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: theme.colorScheme.primary.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  l10n.isArabic ? service.categoryName : service.categoryNameEn,
                  style: TextStyle(fontSize: 11, color: theme.colorScheme.primary, fontWeight: FontWeight.w600),
                ),
              ),
              const SizedBox(width: 8),
              Icon(Icons.location_on_outlined, size: 14, color: secondaryColor),
              const SizedBox(width: 2),
              Flexible(
                child: Text(
                  service.city,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12, color: secondaryColor),
                ),
              ),
              if (service.distanceKm != null)
                Text(
                  ' (${service.distanceKm} ${l10n.tr("كم", "km")})',
                  style: TextStyle(fontSize: 11, color: theme.colorScheme.primary),
                ),
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: AppTheme.darbGold.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  '${pricingTypeLabel(service.pricingType, l10n.isArabic)}${service.price > 0 ? ' • ${service.price.toInt()} ${service.currency}' : ''}',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 11),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            service.title,
            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
          ),
          const SizedBox(height: 4),
          Text(
            service.description,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(color: secondaryColor, fontSize: 13),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => ProviderProfileScreen(providerId: service.providerId)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.person_outline, size: 17),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          service.providerName,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                      ),
                      if (service.providerHasBlueBadge) ...[
                        const SizedBox(width: 4),
                        const Icon(Icons.verified, size: 16, color: Colors.blue),
                      ] else if (service.providerVerified) ...[
                        const SizedBox(width: 4),
                        const Icon(Icons.verified_user, size: 15, color: AppTheme.yemeniGreen),
                      ],
                      const SizedBox(width: 8),
                      const Icon(Icons.star, size: 15, color: AppTheme.starColor),
                      Text(' ${service.averageRating}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
              ),
              OutlinedButton(
                onPressed: () => showCreateRequestSheet(context, targetService: service),
                child: Text(l10n.tr('طلب الخدمة', 'Request')),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
