import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import '../models/models.dart';
import '../network/api_client.dart';
import '../network/realtime_service.dart';

class MarketplaceProvider extends ChangeNotifier {
  final ApiClient _api;
  RealtimeService? _realtime;
  StreamSubscription<Map<String, dynamic>>? _rtSub;
  final StreamController<Map<String, dynamic>> _realtimeChatCtrl =
      StreamController<Map<String, dynamic>>.broadcast();
  final Map<int, Uint8List> _mediaCache = {};

  Stream<Map<String, dynamic>> get realtimeChatStream => _realtimeChatCtrl.stream;

  List<CategoryModel> categories = [];
  List<GovernorateModel> governorates = [];
  List<ServiceModel> services = [];
  List<ProviderDirectoryModel> providersDirectory = [];
  List<AdModel> ads = [];
  List<ServiceRequestModel> myRequests = [];
  List<ServiceRequestModel> departmentFeed = [];
  List<ConversationThreadModel> conversations = [];
  List<UnifiedConversationModel> unifiedConversations = [];
  List<SubscriptionPlanModel> plans = [];
  Map<String, dynamic>? mySubscription;
  PlatformPolicyModel platformPolicy = PlatformPolicyModel();
  List<NotificationModel> notifications = [];
  List<Map<String, dynamic>> myPayments = [];
  List<Map<String, dynamic>> myCategoryProposals = [];
  List<Map<String, dynamic>> favoriteItems = [];
  Map<String, dynamic>? referralSummary;
  final Set<String> _favoriteKeys = {};

  double? currentLat;
  double? currentLng;
  bool isLoading = false;
  String? errorMessage;
  String? requestsLoadError;

  MarketplaceProvider({required ApiClient api}) : _api = api;

  void startRealtime() {
    _realtime ??= RealtimeService(
      baseUrl: _api.baseUrl,
      tokenProvider: _api.getAccessToken,
    );
    _rtSub ??= _realtime!.events.listen(_onRealtimeEvent);
    _realtime!.start();
  }

  void stopRealtime() {
    _realtime?.stop();
  }

  void _onRealtimeEvent(Map<String, dynamic> ev) {
    final type = ev['type']?.toString();
    if (type == 'notification' && ev['notification'] is Map<String, dynamic>) {
      final n = NotificationModel.fromJson(ev['notification'] as Map<String, dynamic>);
      if (notifications.every((existing) => existing.id != n.id)) {
        notifications = [n, ...notifications];
        notifyListeners();
      }
    } else if (type == 'chat_message') {
      if (!_realtimeChatCtrl.isClosed) {
        _realtimeChatCtrl.add(ev);
      }
    }
  }

  Future<Uint8List?> fetchMediaBytes(int mediaId) async {
    if (_mediaCache.containsKey(mediaId)) return _mediaCache[mediaId];
    final bytes = await _api.getBinary('/media/$mediaId');
    if (bytes != null && bytes.isNotEmpty) {
      _mediaCache[mediaId] = bytes;
    }
    return bytes;
  }

  @override
  void dispose() {
    _rtSub?.cancel();
    _realtime?.dispose();
    _realtimeChatCtrl.close();
    super.dispose();
  }

  bool isFavorite(String targetType, int targetId) => _favoriteKeys.contains('$targetType:$targetId');

  Future<bool> detectGpsLocation() async {
    try {
      LocationPermission perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission();
      }
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        errorMessage = 'يرجى السماح بصلاحية الموقع (GPS) لتحديد موقعك.';
        notifyListeners();
        return false;
      }
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium),
      );
      currentLat = pos.latitude;
      currentLng = pos.longitude;
      notifyListeners();
      return true;
    } catch (e) {
      errorMessage = 'تعذر الحصول على الموقع الحالي: $e';
      notifyListeners();
      return false;
    }
  }

  Future<void> loadPlatformPolicy() async {
    try {
      final res = await _api.get('/monetization/policy', auth: false);
      platformPolicy = PlatformPolicyModel.fromJson(res['data'] as Map<String, dynamic>);
      notifyListeners();
    } catch (_) {}
  }

  Future<void> loadCategories() async {
    try {
      final res = await _api.get('/categories', auth: false);
      final list = res['data'] as List<dynamic>;
      categories = list.map((e) => CategoryModel.fromJson(e as Map<String, dynamic>)).toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> loadLocations() async {
    if (governorates.isNotEmpty) return;
    try {
      final res = await _api.get('/categories/locations', auth: false);
      final countries = res['data'] as List<dynamic>;
      final loaded = <GovernorateModel>[];
      for (final c in countries) {
        final govs = (c as Map<String, dynamic>)['governorates'] as List<dynamic>? ?? const [];
        for (final g in govs) {
          loaded.add(GovernorateModel.fromJson(g as Map<String, dynamic>));
        }
      }
      governorates = loaded;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> loadAds({String city = ''}) async {
    try {
      final qs = city.isNotEmpty && city != 'الكل' ? '?city=${Uri.encodeQueryComponent(city)}' : '';
      final res = await _api.get('/business/ads$qs', auth: false);
      final list = res['data'] as List<dynamic>;
      ads = list.map((e) => AdModel.fromJson(e as Map<String, dynamic>)).toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> loadServices({
    String query = '',
    int? categoryId,
    int? providerId,
    String governorate = 'الكل',
    String city = 'الكل',
    String pricingType = '',
    String currency = '',
    String deliveryMode = '',
    bool verifiedOnly = false,
    String sort = '',
  }) async {
    isLoading = true;
    errorMessage = null;
    notifyListeners();
    try {
      final params = <String>[];
      if (query.trim().isNotEmpty) params.add('q=${Uri.encodeQueryComponent(query.trim())}');
      if (categoryId != null) params.add('categoryId=$categoryId');
      if (providerId != null) params.add('providerId=$providerId');
      if (governorate.isNotEmpty && governorate != 'الكل') {
        params.add('governorate=${Uri.encodeQueryComponent(governorate)}');
      }
      if (city.isNotEmpty && city != 'الكل') params.add('city=${Uri.encodeQueryComponent(city)}');
      if (pricingType.isNotEmpty) params.add('pricingType=$pricingType');
      if (currency.isNotEmpty) params.add('currency=$currency');
      if (deliveryMode.isNotEmpty) params.add('deliveryMode=$deliveryMode');
      if (verifiedOnly) params.add('verifiedOnly=true');
      if (currentLat != null && currentLng != null) {
        params.add('lat=$currentLat&lng=$currentLng');
      }
      if (sort.isNotEmpty) params.add('sort=$sort');
      final qs = params.isEmpty ? '' : '?${params.join('&')}';

      final res = await _api.get('/services$qs', auth: false);
      final list = res['data'] as List<dynamic>;
      services = list.map((e) => ServiceModel.fromJson(e as Map<String, dynamic>)).toList();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  // Path A: Search & Browse Approved Providers Directory
  Future<void> loadProvidersDirectory({
    String query = '',
    int? categoryId,
    String governorate = 'الكل',
    String workMode = '',
    bool blueBadgeOnly = false,
    String sort = 'top_rated',
  }) async {
    isLoading = true;
    errorMessage = null;
    notifyListeners();
    try {
      final params = <String>[];
      if (query.trim().isNotEmpty) params.add('q=${Uri.encodeQueryComponent(query.trim())}');
      if (categoryId != null) params.add('categoryId=$categoryId');
      if (governorate.isNotEmpty && governorate != 'الكل') {
        params.add('governorate=${Uri.encodeQueryComponent(governorate)}');
      }
      if (workMode.isNotEmpty) params.add('workMode=$workMode');
      if (blueBadgeOnly) params.add('blueBadgeOnly=true');
      if (currentLat != null && currentLng != null) params.add('lat=$currentLat&lng=$currentLng');
      if (sort.isNotEmpty) params.add('sort=$sort');
      final qs = params.isEmpty ? '' : '?${params.join('&')}';

      final res = await _api.get('/providers$qs', auth: false);
      final list = res['data'] as List<dynamic>;
      providersDirectory = list.map((e) => ProviderDirectoryModel.fromJson(e as Map<String, dynamic>)).toList();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<Map<String, dynamic>> getProviderProfile(int providerId) async {
    final res = await _api.get('/providers/$providerId/full', auth: false);
    return res['data'] as Map<String, dynamic>;
  }

  Future<bool> createPortfolioItem({
    required String title,
    required String description,
    int? categoryId,
    String completedLabel = '',
    String externalUrl = '',
    int? mediaFileId,
  }) async {
    try {
      await _api.post('/providers/portfolio', body: {
        'title': title,
        'description': description,
        if (categoryId != null) 'categoryId': categoryId,
        'completedLabel': completedLabel,
        'externalUrl': externalUrl,
        if (mediaFileId != null) 'mediaFileId': mediaFileId,
      });
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> deletePortfolioItem(int id) async {
    try {
      await _api.delete('/providers/portfolio/$id');
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<void> loadFavorites() async {
    try {
      final res = await _api.get('/favorites');
      final list = res['data'] as List<dynamic>;
      favoriteItems = List<Map<String, dynamic>>.from(list);
      _favoriteKeys.clear();
      for (final m in favoriteItems) {
        _favoriteKeys.add('${m['targetType']}:${m['targetId']}');
      }
      notifyListeners();
    } catch (_) {}
  }

  Future<void> toggleFavorite(String targetType, int targetId) async {
    final key = '$targetType:$targetId';
    try {
      if (_favoriteKeys.contains(key)) {
        await _api.delete('/favorites/$targetType/$targetId');
        _favoriteKeys.remove(key);
        favoriteItems.removeWhere((m) => '${m['targetType']}:${m['targetId']}' == key);
      } else {
        await _api.post('/favorites', body: {'targetType': targetType, 'targetId': targetId});
        _favoriteKeys.add(key);
        await loadFavorites();
      }
      notifyListeners();
    } catch (_) {}
  }

  Future<bool> createService({
    required int categoryId,
    required String title,
    required String description,
    required String pricingType,
    String currency = 'USD',
    String deliveryMode = 'both',
    required double price,
    required String durationLabel,
    required String governorate,
    required String district,
    required String city,
  }) async {
    try {
      await _api.post('/services', body: {
        'categoryId': categoryId,
        'title': title,
        'description': description,
        'pricingType': pricingType,
        'currency': currency,
        'deliveryMode': deliveryMode,
        'price': price,
        'durationLabel': durationLabel,
        'governorate': governorate,
        'district': district,
        'city': city,
        if (currentLat != null) 'latitude': currentLat,
        if (currentLng != null) 'longitude': currentLng,
      });
      await loadServices();
      await loadCategories();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateService({
    required int serviceId,
    required int categoryId,
    required String title,
    required String description,
    required String pricingType,
    String currency = 'USD',
    String deliveryMode = 'both',
    required double price,
    required String durationLabel,
    required String governorate,
    required String district,
    required String city,
  }) async {
    try {
      await _api.put('/services/$serviceId', body: {
        'categoryId': categoryId,
        'title': title,
        'description': description,
        'pricingType': pricingType,
        'currency': currency,
        'deliveryMode': deliveryMode,
        'price': price,
        'durationLabel': durationLabel,
        'governorate': deliveryMode == 'remote' ? '' : governorate,
        'district': deliveryMode == 'remote' ? '' : district,
        'city': deliveryMode == 'remote' ? '' : city,
        if (deliveryMode != 'remote' && currentLat != null) 'latitude': currentLat,
        if (deliveryMode != 'remote' && currentLng != null) 'longitude': currentLng,
      });
      await loadServices();
      await loadCategories();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> deleteService(int id) async {
    try {
      await _api.delete('/services/$id');
      services.removeWhere((s) => s.id == id);
      notifyListeners();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<int?> createBroadcastRequest({
    required int categoryId,
    int? serviceId,
    required String title,
    required String details,
    required String address,
    required String governorate,
    required String district,
    required String city,
    required String preferredDate,
    String bookingSlot = '',
    required String pricingType,
    String currency = 'YER',
    String deliveryMode = 'onsite',
    double budget = 0,
  }) async {
    errorMessage = null;
    try {
      final isRemote = deliveryMode == 'remote';
      final res = await _api.post('/requests', body: {
        'categoryId': categoryId,
        if (serviceId != null) 'serviceId': serviceId,
        'title': title,
        'details': details,
        'address': isRemote ? 'عن بُعد (أونلاين)' : address,
        'governorate': isRemote ? 'عن بُعد' : governorate,
        'district': isRemote ? 'أونلاين' : district,
        'city': isRemote ? 'عن بُعد' : city,
        if (!isRemote && currentLat != null) 'latitude': currentLat,
        if (!isRemote && currentLng != null) 'longitude': currentLng,
        'preferredDate': preferredDate,
        'bookingSlot': bookingSlot,
        'pricingType': pricingType,
        'currency': currency,
        'deliveryMode': deliveryMode,
        'budget': budget,
      });
      await loadMyRequests();
      return (res['data']['notifiedProvidersCount'] as num?)?.toInt() ?? 0;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<void> loadMyRequests() async {
    isLoading = true;
    requestsLoadError = null;
    notifyListeners();
    try {
      final res = await _api.get('/requests/my');
      final list = res['data'] as List<dynamic>;
      myRequests = list.map((e) => ServiceRequestModel.fromJson(e as Map<String, dynamic>)).toList();
    } catch (e) {
      requestsLoadError = e.toString();
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<void> loadConversations() async {
    try {
      final [reqRes, uniRes] = await Future.wait([
        _api.get('/requests/conversations'),
        _api.get('/conversations/all'),
      ]);
      conversations = (reqRes['data'] as List<dynamic>)
          .map((e) => ConversationThreadModel.fromJson(e as Map<String, dynamic>))
          .toList();
      unifiedConversations = (uniRes['data'] as List<dynamic>)
          .map((e) => UnifiedConversationModel.fromJson(e as Map<String, dynamic>))
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<int?> startInquiryChat({
    required int providerId,
    int? serviceId,
    required String message,
  }) async {
    try {
      final res = await _api.post('/conversations/inquiry', body: {
        'providerId': providerId,
        if (serviceId != null) 'serviceId': serviceId,
        'message': message,
      });
      await loadConversations();
      return (res['data']['conversationId'] as num?)?.toInt();
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<List<ChatMessageModel>> loadUnifiedConversationMessages(int conversationId) async {
    final res = await _api.get('/conversations/$conversationId/messages');
    final list = res['data'] as List<dynamic>;
    return list.map((e) => ChatMessageModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<ChatMessageModel> sendUnifiedConversationMessage(
    int conversationId,
    String content, {
    String msgType = 'text',
    double? latitude,
    double? longitude,
    int? mediaFileId,
  }) async {
    final res = await _api.post('/conversations/$conversationId/messages', body: {
      'msgType': msgType,
      'content': content,
      if (latitude != null) 'latitude': latitude,
      if (longitude != null) 'longitude': longitude,
      if (mediaFileId != null) 'mediaFileId': mediaFileId,
    });
    return ChatMessageModel.fromJson(res['data'] as Map<String, dynamic>);
  }

  Future<bool> blockUser(int targetUserId, {String reason = ''}) async {
    try {
      await _api.post('/conversations/users/$targetUserId/block', body: {'reason': reason});
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<void> loadDepartmentFeed({String city = 'الكل', String deliveryMode = '', bool sortNearest = false}) async {
    try {
      final params = <String>[];
      if (city.isNotEmpty && city != 'الكل') params.add('city=${Uri.encodeQueryComponent(city)}');
      if (deliveryMode.isNotEmpty) params.add('deliveryMode=$deliveryMode');
      if (currentLat != null && currentLng != null) {
        params.add('lat=$currentLat&lng=$currentLng');
        if (sortNearest) params.add('sort=nearest');
      }
      final qs = params.isEmpty ? '' : '?${params.join('&')}';
      final res = await _api.get('/requests/department-feed$qs');
      final list = res['data'] as List<dynamic>;
      departmentFeed = list.map((e) => ServiceRequestModel.fromJson(e as Map<String, dynamic>)).toList();
      errorMessage = null;
      notifyListeners();
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
    }
  }

  Future<ServiceRequestModel> getRequestDetails(int id) async {
    final res = await _api.get('/requests/$id');
    return ServiceRequestModel.fromJson(res['data'] as Map<String, dynamic>);
  }

  Future<bool> submitOffer({
    required int requestId,
    required double price,
    String currency = 'USD',
    required String durationLabel,
    required String message,
  }) async {
    try {
      await _api.post('/requests/$requestId/offers', body: {
        'price': price,
        'currency': currency,
        'durationLabel': durationLabel,
        'message': message,
      });
      await loadDepartmentFeed();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> acceptOffer({required int requestId, required int offerId}) async {
    try {
      await _api.post('/requests/$requestId/offers/$offerId/accept');
      await loadMyRequests();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> reopenRequest(int requestId, String reason) async {
    try {
      await _api.post('/requests/$requestId/reopen', body: {'reason': reason});
      await loadMyRequests();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateRequestStatus(
    int requestId,
    String status, {
    String deliveryNote = '',
    String cancelReason = '',
  }) async {
    try {
      await _api.patch('/requests/$requestId/status', body: {
        'status': status,
        if (deliveryNote.isNotEmpty) 'deliveryNote': deliveryNote,
        if (cancelReason.isNotEmpty) 'cancelReason': cancelReason,
      });
      await loadMyRequests();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> raiseDispute({
    required int requestId,
    required String reason,
    required String description,
  }) async {
    try {
      await _api.post('/requests/$requestId/disputes', body: {
        'reason': reason,
        'description': description,
      });
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<List<ChatMessageModel>> loadMessages(int requestId) async {
    final res = await _api.get('/requests/$requestId/messages');
    final list = res['data'] as List<dynamic>;
    return list.map((e) => ChatMessageModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<ChatMessageModel> sendMessage(
    int requestId,
    String content, {
    String msgType = 'text',
    double? latitude,
    double? longitude,
    int? mediaFileId,
  }) async {
    final res = await _api.post('/requests/$requestId/messages', body: {
      'msgType': msgType,
      'content': content,
      if (latitude != null) 'latitude': latitude,
      if (longitude != null) 'longitude': longitude,
      if (mediaFileId != null) 'mediaFileId': mediaFileId,
    });
    return ChatMessageModel.fromJson(res['data'] as Map<String, dynamic>);
  }

  Future<bool> submitReview({required int requestId, required int rating, required String comment}) async {
    try {
      await _api.post('/reviews', body: {'requestId': requestId, 'rating': rating, 'comment': comment});
      await loadMyRequests();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> proposeCategory({required String nameAr, String nameEn = '', String description = ''}) async {
    try {
      await _api.post('/categories/proposals', body: {
        'nameAr': nameAr,
        'nameEn': nameEn,
        'description': description,
      });
      await loadMyCategoryProposals();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<void> loadMyCategoryProposals() async {
    try {
      final res = await _api.get('/categories/proposals/my');
      myCategoryProposals = List<Map<String, dynamic>>.from(res['data'] as List<dynamic>);
      notifyListeners();
    } catch (_) {}
  }

  Future<int?> uploadSecureMedia({
    required String purpose,
    required String originalName,
    required String base64Data,
  }) async {
    try {
      final res = await _api.post('/media/upload', body: {
        'purpose': purpose,
        'originalName': originalName,
        'base64Data': base64Data,
      });
      return (res['data']['id'] as num?)?.toInt();
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<Map<String, dynamic>?> validateCoupon({
    required String code,
    required double amount,
    required String currency,
    required String purpose,
  }) async {
    try {
      final res = await _api.post('/monetization/coupons/validate', body: {
        'code': code,
        'amount': amount,
        'currency': currency,
        'purpose': purpose,
      });
      return res['data'] as Map<String, dynamic>;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return null;
    }
  }

  Future<void> loadBusinessData() async {
    try {
      await loadPlatformPolicy();
      final pRes = await _api.get('/business/plans', auth: false);
      plans = (pRes['data'] as List<dynamic>)
          .map((e) => SubscriptionPlanModel.fromJson(e as Map<String, dynamic>))
          .toList();
      final subRes = await _api.get('/business/my-subscription');
      mySubscription = subRes['data'] as Map<String, dynamic>;
      final payRes = await _api.get('/monetization/payments/my');
      myPayments = List<Map<String, dynamic>>.from(payRes['data'] as List<dynamic>);
      final refRes = await _api.get('/monetization/referrals/my');
      referralSummary = refRes['data'] as Map<String, dynamic>;
      notifyListeners();
    } catch (_) {}
  }

  Future<bool> subscribeToPlan(
    int planId, {
    String currency = 'YER',
    String paymentMethod = 'manual_transfer',
    String paymentRef = '',
    String couponCode = '',
    int? receiptMediaId,
  }) async {
    try {
      await _api.post('/monetization/subscriptions/checkout', body: {
        'planId': planId,
        'currency': currency,
        'paymentMethod': paymentMethod,
        'paymentRef': paymentRef,
        if (couponCode.isNotEmpty) 'couponCode': couponCode,
        if (receiptMediaId != null) 'receiptMediaId': receiptMediaId,
      });
      await loadBusinessData();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> requestBlueBadge({
    String currency = 'YER',
    String paymentMethod = 'manual_transfer',
    String paymentRef = '',
    String couponCode = '',
    String notes = '',
    int? receiptMediaId,
  }) async {
    try {
      await _api.post('/monetization/blue-badge/request', body: {
        'currency': currency,
        'paymentMethod': paymentMethod,
        'paymentRef': paymentRef,
        if (couponCode.isNotEmpty) 'couponCode': couponCode,
        'notes': notes,
        if (receiptMediaId != null) 'receiptMediaId': receiptMediaId,
      });
      await loadBusinessData();
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<bool> requestAd({
    required String titleAr,
    required String titleEn,
    required String subtitleAr,
    required String targetCity,
  }) async {
    try {
      await _api.post('/business/ads', body: {
        'titleAr': titleAr,
        'titleEn': titleEn,
        'subtitleAr': subtitleAr,
        'targetCity': targetCity,
      });
      return true;
    } catch (e) {
      errorMessage = e.toString();
      notifyListeners();
      return false;
    }
  }

  Future<void> loadNotifications() async {
    try {
      final res = await _api.get('/notifications');
      final list = res['data'] as List<dynamic>;
      notifications = list.map((e) => NotificationModel.fromJson(e as Map<String, dynamic>)).toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> markNotificationRead(int id) async {
    try {
      await _api.patch('/notifications/$id/read');
      await loadNotifications();
    } catch (_) {}
  }
}
