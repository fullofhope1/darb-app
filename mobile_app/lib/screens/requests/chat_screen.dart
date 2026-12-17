import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/models/models.dart';
import '../../core/providers/auth_provider.dart';
import '../../core/providers/marketplace_provider.dart';
import '../../core/security/input_validator.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/file_picker_helper.dart';
import '../../core/widgets/darb_widgets.dart';

class ChatScreen extends StatefulWidget {
  final int? requestId;
  final int? conversationId;
  final bool isAgreed;
  final String title;

  const ChatScreen({
    super.key,
    this.requestId,
    this.conversationId,
    this.isAgreed = true,
    required this.title,
  });

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _msgController = TextEditingController();
  final _scrollCtrl = ScrollController();
  StreamSubscription<Map<String, dynamic>>? _rtSub;
  List<ChatMessageModel> _messages = [];
  bool _loading = true;
  bool _sending = false;

  bool get _isUnified => widget.conversationId != null;

  @override
  void initState() {
    super.initState();
    _loadMessages();
    _rtSub = context.read<MarketplaceProvider>().realtimeChatStream.listen(_onRealtimeMessage);
  }

  @override
  void dispose() {
    _rtSub?.cancel();
    _scrollCtrl.dispose();
    _msgController.dispose();
    super.dispose();
  }

  void _onRealtimeMessage(Map<String, dynamic> ev) {
    final matchesThread = _isUnified
        ? (ev['conversationId'] as num?)?.toInt() == widget.conversationId
        : (ev['requestId'] as num?)?.toInt() == widget.requestId;
    if (!matchesThread || ev['message'] is! Map<String, dynamic>) return;
    final incoming = ChatMessageModel.fromJson(ev['message'] as Map<String, dynamic>);
    if (!mounted) return;
    if (_messages.any((m) => m.id == incoming.id)) return;
    setState(() => _messages.add(incoming));
    _scrollToBottom();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _loadMessages() async {
    setState(() => _loading = true);
    try {
      final mp = context.read<MarketplaceProvider>();
      final msgs = _isUnified
          ? await mp.loadUnifiedConversationMessages(widget.conversationId!)
          : await mp.loadMessages(widget.requestId!);
      if (mounted) {
        setState(() => _messages = msgs);
        _scrollToBottom();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _sendText() async {
    final err = InputValidator.validateRequired(_msgController.text, 'الرسالة');
    if (err != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      return;
    }
    setState(() => _sending = true);
    try {
      final mp = context.read<MarketplaceProvider>();
      final sent = _isUnified
          ? await mp.sendUnifiedConversationMessage(widget.conversationId!, _msgController.text.trim())
          : await mp.sendMessage(widget.requestId!, _msgController.text.trim());
      _msgController.clear();
      if (mounted && _messages.every((m) => m.id != sent.id)) {
        setState(() => _messages.add(sent));
        _scrollToBottom();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _sendAttachment(LocaleProvider l10n) async {
    if (!widget.isAgreed) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(l10n.tr(
            'إرسال الصور والملفات متاح بعد تأكيد الاتفاق وقبول العرض فقط.',
            'Attachments are allowed only after agreement.',
          )),
        ),
      );
      return;
    }
    final picked = await pickSecureUploadFile();
    if (picked == null || !mounted) return;
    setState(() => _sending = true);
    final mp = context.read<MarketplaceProvider>();
    final messenger = ScaffoldMessenger.of(context);
    try {
      final mediaId = await mp.uploadSecureMedia(
        purpose: 'request_attachment',
        originalName: picked.name,
        base64Data: picked.base64Data,
      );
      if (mediaId == null) {
        messenger.showSnackBar(SnackBar(content: Text(mp.errorMessage ?? l10n.tr('تعذر رفع الملف', 'Upload failed'))));
        return;
      }
      final lower = picked.name.toLowerCase();
      final isImg = lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp');
      final msgType = isImg ? 'image' : 'file';
      final caption = picked.name;
      final sent = _isUnified
          ? await mp.sendUnifiedConversationMessage(
              widget.conversationId!,
              caption,
              msgType: msgType,
              mediaFileId: mediaId,
            )
          : await mp.sendMessage(
              widget.requestId!,
              caption,
              msgType: msgType,
              mediaFileId: mediaId,
            );
      if (mounted && _messages.every((m) => m.id != sent.id)) {
        setState(() => _messages.add(sent));
        _scrollToBottom();
      }
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _sendGpsPin() async {
    if (!widget.isAgreed) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('مشاركة الموقع الدقيق متاحة بعد تأكيد الاتفاق وقبول العرض فقط.')),
      );
      return;
    }
    final mp = context.read<MarketplaceProvider>();
    final messenger = ScaffoldMessenger.of(context);
    final ok = await mp.detectGpsLocation();
    if (!ok || mp.currentLat == null || mp.currentLng == null) {
      messenger.showSnackBar(SnackBar(content: Text(mp.errorMessage ?? 'GPS error')));
      return;
    }
    setState(() => _sending = true);
    try {
      final text = 'موقعي الحالي (${mp.currentLat!.toStringAsFixed(4)}, ${mp.currentLng!.toStringAsFixed(4)})';
      final sent = _isUnified
          ? await mp.sendUnifiedConversationMessage(
              widget.conversationId!,
              text,
              msgType: 'location',
              latitude: mp.currentLat,
              longitude: mp.currentLng,
            )
          : await mp.sendMessage(
              widget.requestId!,
              text,
              msgType: 'location',
              latitude: mp.currentLat,
              longitude: mp.currentLng,
            );
      if (mounted && _messages.every((m) => m.id != sent.id)) {
        setState(() => _messages.add(sent));
        _scrollToBottom();
      }
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final myId = context.watch<AuthProvider>().user?.id;
    final l10n = context.watch<LocaleProvider>();
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Text('${l10n.tr('محادثة:', 'Chat:')} ${widget.title}'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadMessages),
        ],
      ),
      body: Column(
        children: [
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            color: (widget.isAgreed ? theme.colorScheme.primary : AppTheme.darbGold).withValues(alpha: 0.14),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  widget.isAgreed ? Icons.lock : Icons.shield_outlined,
                  size: 14,
                  color: widget.isAgreed ? theme.colorScheme.primary : AppTheme.darbGold,
                ),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    widget.isAgreed
                        ? l10n.tr('محادثة مشفرة وفورية بـ AES-256-GCM مع دعم الصور والموقع GPS',
                            'Live AES-256-GCM Encrypted Chat + Photos & GPS')
                        : l10n.tr('استفسار ما قبل الاتفاق: تُحجب الأرقام والروابط تلقائياً لحماية الطرفين.',
                            'Pre-agreement Inquiry: Phone numbers & URLs are masked automatically.'),
                    style: TextStyle(
                      fontSize: 11,
                      color: widget.isAgreed ? theme.colorScheme.primary : AppTheme.darbGold,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _messages.isEmpty
                    ? Center(child: Text(l10n.tr('لا توجد رسائل بعد.', 'No messages yet.')))
                    : ListView.builder(
                        controller: _scrollCtrl,
                        padding: const EdgeInsets.all(12),
                        itemCount: _messages.length,
                        itemBuilder: (context, idx) {
                          final m = _messages[idx];
                          final isMine = m.senderId == myId;
                          return Align(
                            alignment: isMine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              constraints: const BoxConstraints(maxWidth: 300),
                              decoration: BoxDecoration(
                                color: isMine
                                    ? AppTheme.yemeniGreen.withValues(alpha: 0.14)
                                    : theme.colorScheme.surfaceContainerHigh,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(m.senderName, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                                  const SizedBox(height: 4),
                                  if (m.mediaFileId != null && m.isImage) ...[
                                    DarbProtectedImage(
                                      mediaId: m.mediaFileId!,
                                      width: 220,
                                      height: 160,
                                      borderRadius: 10,
                                    ),
                                    const SizedBox(height: 6),
                                  ] else if (m.mediaFileId != null && m.isFile) ...[
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                      decoration: BoxDecoration(
                                        color: theme.colorScheme.surface,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(Icons.insert_drive_file_outlined, size: 16, color: theme.colorScheme.primary),
                                          const SizedBox(width: 6),
                                          Flexible(child: Text(m.content, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600))),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                  ],
                                  if (!(m.mediaFileId != null && m.isFile)) Text(m.content),
                                  if (m.msgType == 'location' && m.latitude != null && m.longitude != null) ...[
                                    const SizedBox(height: 6),
                                    TextButton.icon(
                                      onPressed: () {
                                        final uri = Uri.parse('https://maps.google.com/?q=${m.latitude},${m.longitude}');
                                        launchUrl(uri, mode: LaunchMode.externalApplication);
                                      },
                                      icon: const Icon(Icons.map_outlined, size: 16),
                                      label: Text(l10n.tr('فتح في الخرائط', 'Open in Maps')),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Row(
                children: [
                  if (widget.isAgreed) ...[
                    IconButton(
                      tooltip: l10n.tr('إرفاق صورة أو ملف', 'Attach Photo/File'),
                      onPressed: _sending ? null : () => _sendAttachment(l10n),
                      icon: Icon(Icons.attach_file_rounded, color: theme.colorScheme.primary),
                    ),
                    IconButton(
                      tooltip: l10n.tr('مشاركة موقعي GPS', 'Share GPS Pin'),
                      onPressed: _sending ? null : _sendGpsPin,
                      icon: Icon(Icons.location_on_outlined, color: theme.colorScheme.primary),
                    ),
                  ],
                  Expanded(
                    child: TextField(
                      controller: _msgController,
                      onSubmitted: (_) => _sending ? null : _sendText(),
                      decoration: InputDecoration(
                        hintText: l10n.tr('اكتب رسالتك هنا...', 'Type your message...'),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sending ? null : _sendText,
                    icon: _sending
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.send),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
