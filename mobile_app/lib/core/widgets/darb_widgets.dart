import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../providers/marketplace_provider.dart';
import '../theme/app_theme.dart';

/// Card wrapper following DESIGN.md: 8px radius, 1px outlineVariant border, ambient shadow.
class DarbCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry margin;
  final VoidCallback? onTap;

  const DarbCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.margin = const EdgeInsets.only(bottom: 16),
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      margin: margin,
      decoration: BoxDecoration(
        color: isDark ? AppTheme.darkSurface : Colors.white,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: isDark ? Colors.white.withValues(alpha: 0.1) : AppTheme.outlineVariant,
        ),
        boxShadow: isDark ? null : AppTheme.cardShadow,
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: onTap,
          child: Padding(padding: padding, child: child),
        ),
      ),
    );
  }
}

/// Smooth 6-box LTR OTP input backed by a single TextField for seamless typing, backspace, editing, and paste.
class DarbOtpInput extends StatefulWidget {
  final ValueChanged<String> onChanged;
  final bool autofocus;

  const DarbOtpInput({
    super.key,
    required this.onChanged,
    this.autofocus = false,
  });

  @override
  State<DarbOtpInput> createState() => _DarbOtpInputState();
}

class _DarbOtpInputState extends State<DarbOtpInput> {
  final TextEditingController _ctrl = TextEditingController();
  final FocusNode _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ctrl.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final code = _ctrl.text;
    final activeIndex = _focus.hasFocus ? code.length.clamp(0, 5) : -1;

    return Directionality(
      textDirection: TextDirection.ltr,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          GestureDetector(
            onTap: () => _focus.requestFocus(),
            child: Stack(
              alignment: Alignment.center,
              children: [
                Row(
                  children: List.generate(6, (idx) {
                    final hasChar = idx < code.length;
                    final isActive = idx == activeIndex;
                    return Expanded(
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 120),
                        height: 54,
                        margin: EdgeInsets.only(right: idx < 5 ? 6 : 0),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: isDark ? AppTheme.darkElevated : Colors.white,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: isActive
                                ? theme.colorScheme.primary
                                : (hasChar
                                    ? AppTheme.yemeniGreen.withValues(alpha: 0.65)
                                    : (isDark ? Colors.white24 : AppTheme.outlineVariant)),
                            width: isActive ? 2 : 1.2,
                          ),
                        ),
                        child: Text(
                          hasChar ? code[idx] : '',
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: isDark ? AppTheme.darkText : AppTheme.onSurface,
                          ),
                        ),
                      ),
                    );
                  }),
                ),
                Positioned.fill(
                  child: Opacity(
                    opacity: 0.01,
                    child: TextField(
                      controller: _ctrl,
                      focusNode: _focus,
                      autofocus: widget.autofocus,
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      autofillHints: const [AutofillHints.oneTimeCode],
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      style: const TextStyle(color: Colors.transparent, fontSize: 1),
                      cursorColor: Colors.transparent,
                      decoration: const InputDecoration(
                        counterText: '',
                        filled: false,
                        border: InputBorder.none,
                        enabledBorder: InputBorder.none,
                        focusedBorder: InputBorder.none,
                        contentPadding: EdgeInsets.zero,
                      ),
                      onChanged: (val) {
                        setState(() {});
                        widget.onChanged(val);
                      },
                    ),
                  ),
                ),
              ],
            ),
          ),
          if (code.isNotEmpty)
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton.icon(
                style: TextButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                ),
                onPressed: () {
                  _ctrl.clear();
                  setState(() {});
                  widget.onChanged('');
                  _focus.requestFocus();
                },
                icon: const Icon(Icons.backspace_outlined, size: 15),
                label: const Text('مسح / Clear', style: TextStyle(fontSize: 12)),
              ),
            ),
        ],
      ),
    );
  }
}

class DarbStatusChip extends StatelessWidget {
  final String label;
  final Color color;
  final IconData? icon;

  const DarbStatusChip({super.key, required this.label, required this.color, this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: color),
            const SizedBox(width: 4),
          ],
          Text(label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }
}

class DarbSkeletonCard extends StatelessWidget {
  const DarbSkeletonCard({super.key});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final barColor = isDark ? Colors.white12 : AppTheme.surfaceContainer;
    return DarbCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(height: 14, width: 120, color: barColor),
          const SizedBox(height: 10),
          Container(height: 18, width: double.infinity, color: barColor),
          const SizedBox(height: 8),
          Container(height: 14, width: 220, color: barColor),
        ],
      ),
    );
  }
}

class DarbEmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  const DarbEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 52, color: AppTheme.outline),
            const SizedBox(height: 12),
            Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15)),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 14),
              FilledButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }
}

class DarbErrorState extends StatelessWidget {
  final String message;
  final String retryLabel;
  final VoidCallback onRetry;

  const DarbErrorState({
    super.key,
    required this.message,
    required this.retryLabel,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.wifi_off_rounded, size: 48, color: AppTheme.errorColor),
            const SizedBox(height: 10),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(retryLabel)),
          ],
        ),
      ),
    );
  }
}

IconData categoryIconData(String iconName) {
  switch (iconName) {
    case 'build':
    case 'construction':
    case 'plumbing':
    case 'electrical_services':
      return Icons.handyman_outlined;
    case 'code':
    case 'developer_mode':
      return Icons.code;
    case 'security':
      return Icons.security;
    case 'local_shipping':
    case 'delivery_dining':
      return Icons.local_shipping_outlined;
    case 'architecture':
    case 'engineering':
      return Icons.architecture;
    case 'directions_car':
      return Icons.directions_car_outlined;
    case 'palette':
    case 'design_services':
      return Icons.palette_outlined;
    case 'school':
    case 'translate':
      return Icons.school_outlined;
    case 'medical_services':
    case 'health_and_safety':
      return Icons.medical_services_outlined;
    case 'gavel':
    case 'balance':
      return Icons.gavel_outlined;
    case 'cleaning_services':
      return Icons.cleaning_services_outlined;
    case 'camera_alt':
      return Icons.camera_alt_outlined;
    case 'business':
    case 'account_balance':
      return Icons.business_center_outlined;
    case 'solar_power':
      return Icons.solar_power_outlined;
    case 'restaurant':
      return Icons.restaurant_outlined;
    case 'agriculture':
      return Icons.agriculture_outlined;
    case 'event':
      return Icons.event_outlined;
    default:
      return Icons.miscellaneous_services_outlined;
  }
}

String pricingTypeLabel(String type, bool isArabic) {
  switch (type) {
    case 'fixed':
      return isArabic ? 'سعر ثابت' : 'Fixed';
    case 'inspection':
      return isArabic ? 'بعد المعاينة' : 'Inspection';
    default:
      return isArabic ? 'قابل للتفاوض' : 'Negotiable';
  }
}

/// Fetches and caches an image via authenticated ApiClient (`/media/:id`).
class DarbProtectedImage extends StatefulWidget {
  final int mediaId;
  final double? width;
  final double? height;
  final double borderRadius;
  final BoxFit fit;

  const DarbProtectedImage({
    super.key,
    required this.mediaId,
    this.width,
    this.height,
    this.borderRadius = 10,
    this.fit = BoxFit.cover,
  });

  @override
  State<DarbProtectedImage> createState() => _DarbProtectedImageState();
}

class _DarbProtectedImageState extends State<DarbProtectedImage> {
  Future<Uint8List?>? _future;

  @override
  void initState() {
    super.initState();
    _future = context.read<MarketplaceProvider>().fetchMediaBytes(widget.mediaId);
  }

  @override
  void didUpdateWidget(covariant DarbProtectedImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.mediaId != widget.mediaId) {
      _future = context.read<MarketplaceProvider>().fetchMediaBytes(widget.mediaId);
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Uint8List?>(
      future: _future,
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return Container(
            width: widget.width ?? 120,
            height: widget.height ?? 90,
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(widget.borderRadius),
            ),
            child: const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))),
          );
        }
        final bytes = snap.data;
        if (bytes == null || bytes.isEmpty) {
          return Container(
            width: widget.width ?? 64,
            height: widget.height ?? 64,
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(widget.borderRadius),
            ),
            child: const Icon(Icons.broken_image_outlined, size: 22),
          );
        }
        return GestureDetector(
          onTap: () => showDialog(
            context: context,
            builder: (ctx) => Dialog(
              child: Stack(
                children: [
                  InteractiveViewer(child: Image.memory(bytes)),
                  Positioned(
                    top: 4,
                    right: 4,
                    child: IconButton.filled(
                      onPressed: () => Navigator.pop(ctx),
                      icon: const Icon(Icons.close),
                    ),
                  ),
                ],
              ),
            ),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(widget.borderRadius),
            child: Image.memory(
              bytes,
              width: widget.width,
              height: widget.height,
              fit: widget.fit,
            ),
          ),
        );
      },
    );
  }
}

