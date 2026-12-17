class UserModel {
  final int id;
  final String fullName;
  final String email;
  final String phone;
  final String role;
  final bool isProvider;
  final String kycStatus;
  final String kycDocType;
  final String kycRejectionReason;
  final bool isVerified;
  final String blueBadgeStatus;
  final bool hasBlueBadge;
  final int commitmentScore;
  final int completedOrdersCount;
  final String workMode;
  final int experienceYears;
  final String referralCode;
  final String? suspensionUntil;
  final bool emailVerified;
  final bool phoneVerified;
  final String bio;
  final String specialty;
  final String country;
  final String governorate;
  final String district;
  final String city;
  final double? latitude;
  final double? longitude;
  final int serviceRadiusKm;
  final String preferredLang;
  final bool isActive;
  final bool mfaEnabled;
  final List<int> categoryIds;

  UserModel({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phone,
    required this.role,
    required this.isProvider,
    required this.kycStatus,
    required this.kycDocType,
    required this.kycRejectionReason,
    required this.isVerified,
    this.blueBadgeStatus = 'none',
    this.hasBlueBadge = false,
    this.commitmentScore = 100,
    this.completedOrdersCount = 0,
    this.workMode = 'both',
    this.experienceYears = 1,
    this.referralCode = '',
    this.suspensionUntil,
    required this.emailVerified,
    required this.phoneVerified,
    required this.bio,
    required this.specialty,
    required this.country,
    required this.governorate,
    required this.district,
    required this.city,
    this.latitude,
    this.longitude,
    required this.serviceRadiusKm,
    required this.preferredLang,
    required this.isActive,
    required this.mfaEnabled,
    required this.categoryIds,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    final rawCats = json['categoryIds'] as List<dynamic>? ?? const [];
    final bbStatus = json['blueBadgeStatus']?.toString() ?? 'none';
    return UserModel(
      id: (json['id'] as num).toInt(),
      fullName: json['fullName']?.toString() ?? '',
      email: json['email']?.toString() ?? '',
      phone: json['phone']?.toString() ?? '',
      role: json['role']?.toString() ?? 'user',
      isProvider: json['isProvider'] == true || json['isProvider'] == 1,
      kycStatus: json['kycStatus']?.toString() ?? 'none',
      kycDocType: json['kycDocType']?.toString() ?? '',
      kycRejectionReason: json['kycRejectionReason']?.toString() ?? '',
      isVerified: json['isVerified'] == true || json['isVerified'] == 1,
      blueBadgeStatus: bbStatus,
      hasBlueBadge: json['hasBlueBadge'] == true || bbStatus == 'active',
      commitmentScore: (json['commitmentScore'] as num?)?.toInt() ?? 100,
      completedOrdersCount: (json['completedOrdersCount'] as num?)?.toInt() ?? 0,
      workMode: json['workMode']?.toString() ?? 'both',
      experienceYears: (json['experienceYears'] as num?)?.toInt() ?? 1,
      referralCode: json['referralCode']?.toString() ?? '',
      suspensionUntil: json['suspensionUntil']?.toString(),
      emailVerified: json['emailVerified'] == true || json['emailVerified'] == 1,
      phoneVerified: json['phoneVerified'] == true || json['phoneVerified'] == 1,
      bio: json['bio']?.toString() ?? '',
      specialty: json['specialty']?.toString() ?? '',
      country: json['country']?.toString() ?? 'اليمن',
      governorate: json['governorate']?.toString() ?? 'صنعاء',
      district: json['district']?.toString() ?? 'السبعين',
      city: json['city']?.toString() ?? 'صنعاء',
      latitude: (json['latitude'] as num?)?.toDouble(),
      longitude: (json['longitude'] as num?)?.toDouble(),
      serviceRadiusKm: (json['serviceRadiusKm'] as num?)?.toInt() ?? 25,
      preferredLang: json['preferredLang']?.toString() ?? 'ar',
      isActive: json['isActive'] == true || json['isActive'] == 1,
      mfaEnabled: json['mfaEnabled'] == true || json['mfaEnabled'] == 1,
      categoryIds: rawCats.map((e) => (e as num).toInt()).toList(),
    );
  }
}

class GovernorateModel {
  final String nameAr;
  final String nameEn;
  final String city;
  final double? lat;
  final double? lng;
  final List<String> districts;

  GovernorateModel({
    required this.nameAr,
    required this.nameEn,
    required this.city,
    this.lat,
    this.lng,
    required this.districts,
  });

  factory GovernorateModel.fromJson(Map<String, dynamic> json) {
    return GovernorateModel(
      nameAr: json['nameAr']?.toString() ?? '',
      nameEn: json['nameEn']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      lat: (json['lat'] as num?)?.toDouble(),
      lng: (json['lng'] as num?)?.toDouble(),
      districts: (json['districts'] as List<dynamic>? ?? const []).map((e) => e.toString()).toList(),
    );
  }
}

class CategoryModel {
  final int id;
  final String nameAr;
  final String nameEn;
  final String descriptionAr;
  final String descriptionEn;
  final String iconName;
  final bool isSensitive;
  final int serviceCount;
  final int openRequestsCount;
  final int providersCount;

  CategoryModel({
    required this.id,
    required this.nameAr,
    required this.nameEn,
    required this.descriptionAr,
    required this.descriptionEn,
    required this.iconName,
    required this.isSensitive,
    required this.serviceCount,
    required this.openRequestsCount,
    required this.providersCount,
  });

  factory CategoryModel.fromJson(Map<String, dynamic> json) {
    return CategoryModel(
      id: (json['id'] as num).toInt(),
      nameAr: json['nameAr']?.toString() ?? '',
      nameEn: json['nameEn']?.toString() ?? '',
      descriptionAr: json['descriptionAr']?.toString() ?? '',
      descriptionEn: json['descriptionEn']?.toString() ?? '',
      iconName: json['iconName']?.toString() ?? 'category',
      isSensitive: json['isSensitive'] == true,
      serviceCount: (json['serviceCount'] as num?)?.toInt() ?? 0,
      openRequestsCount: (json['openRequestsCount'] as num?)?.toInt() ?? 0,
      providersCount: (json['providersCount'] as num?)?.toInt() ?? 0,
    );
  }

  String localizedName(bool isArabic) => isArabic ? nameAr : nameEn;
}

class ServiceModel {
  final int id;
  final int providerId;
  final int categoryId;
  final String title;
  final String description;
  final String pricingType;
  final String currency;
  final String deliveryMode;
  final double price;
  final String durationLabel;
  final String governorate;
  final String district;
  final String city;
  final double? distanceKm;
  final bool isFeatured;
  final String providerName;
  final String providerSpecialty;
  final bool providerVerified;
  final bool providerHasBlueBadge;
  final int providerCommitmentScore;
  final String categoryName;
  final String categoryNameEn;
  final double averageRating;
  final int reviewCount;

  ServiceModel({
    required this.id,
    required this.providerId,
    required this.categoryId,
    required this.title,
    required this.description,
    required this.pricingType,
    this.currency = 'USD',
    this.deliveryMode = 'both',
    required this.price,
    required this.durationLabel,
    required this.governorate,
    required this.district,
    required this.city,
    this.distanceKm,
    required this.isFeatured,
    required this.providerName,
    required this.providerSpecialty,
    required this.providerVerified,
    this.providerHasBlueBadge = false,
    this.providerCommitmentScore = 100,
    required this.categoryName,
    required this.categoryNameEn,
    required this.averageRating,
    required this.reviewCount,
  });

  factory ServiceModel.fromJson(Map<String, dynamic> json) {
    return ServiceModel(
      id: (json['id'] as num).toInt(),
      providerId: (json['providerId'] as num?)?.toInt() ?? 0,
      categoryId: (json['categoryId'] as num?)?.toInt() ?? 0,
      title: json['title']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      pricingType: json['pricingType']?.toString() ?? 'fixed',
      currency: json['currency']?.toString() ?? 'USD',
      deliveryMode: json['deliveryMode']?.toString() ?? 'both',
      price: (json['price'] as num?)?.toDouble() ?? 0,
      durationLabel: json['durationLabel']?.toString() ?? '',
      governorate: json['governorate']?.toString() ?? '',
      district: json['district']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      distanceKm: (json['distanceKm'] as num?)?.toDouble(),
      isFeatured: json['isFeatured'] == true,
      providerName: json['providerName']?.toString() ?? '',
      providerSpecialty: json['providerSpecialty']?.toString() ?? '',
      providerVerified: json['providerVerified'] == true,
      providerHasBlueBadge:
          json['providerHasBlueBadge'] == true || json['providerBlueBadgeStatus']?.toString() == 'active',
      providerCommitmentScore: (json['providerCommitmentScore'] as num?)?.toInt() ?? 100,
      categoryName: json['categoryName']?.toString() ?? '',
      categoryNameEn: json['categoryNameEn']?.toString() ?? '',
      averageRating: (json['averageRating'] as num?)?.toDouble() ?? 0,
      reviewCount: (json['reviewCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class RequestOfferModel {
  final int id;
  final int requestId;
  final int providerId;
  final double price;
  final String currency;
  final String durationLabel;
  final String message;
  final String status;
  final String providerName;
  final String providerSpecialty;
  final String providerCity;
  final bool providerVerified;
  final bool providerHasBlueBadge;
  final int providerCommitmentScore;
  final double providerRating;
  final String createdAt;

  RequestOfferModel({
    required this.id,
    required this.requestId,
    required this.providerId,
    required this.price,
    this.currency = 'USD',
    required this.durationLabel,
    required this.message,
    required this.status,
    required this.providerName,
    required this.providerSpecialty,
    required this.providerCity,
    required this.providerVerified,
    this.providerHasBlueBadge = false,
    this.providerCommitmentScore = 100,
    required this.providerRating,
    required this.createdAt,
  });

  factory RequestOfferModel.fromJson(Map<String, dynamic> json) {
    return RequestOfferModel(
      id: (json['id'] as num).toInt(),
      requestId: (json['requestId'] as num?)?.toInt() ?? 0,
      providerId: (json['providerId'] as num?)?.toInt() ?? 0,
      price: (json['price'] as num?)?.toDouble() ?? 0,
      currency: json['currency']?.toString() ?? 'USD',
      durationLabel: json['durationLabel']?.toString() ?? '',
      message: json['message']?.toString() ?? '',
      status: json['status']?.toString() ?? 'pending',
      providerName: json['providerName']?.toString() ?? '',
      providerSpecialty: json['providerSpecialty']?.toString() ?? '',
      providerCity: json['providerCity']?.toString() ?? '',
      providerVerified: json['providerVerified'] == true,
      providerHasBlueBadge:
          json['providerHasBlueBadge'] == true || json['providerBlueBadgeStatus']?.toString() == 'active',
      providerCommitmentScore: (json['providerCommitmentScore'] as num?)?.toInt() ?? 100,
      providerRating: (json['providerRating'] as num?)?.toDouble() ?? 0,
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class ServiceRequestModel {
  final int id;
  final int requesterId;
  final String requesterName;
  final int categoryId;
  final String categoryName;
  final String categoryNameEn;
  final int? assignedProviderId;
  final String? assignedProviderName;
  final String title;
  final String details;
  final String address;
  final String governorate;
  final String district;
  final String city;
  final double? latitude;
  final double? longitude;
  final double? distanceKm;
  final String preferredDate;
  final String bookingSlot;
  final String pricingType;
  final String currency;
  final String deliveryMode;
  final double budget;
  final double agreedPrice;
  final String agreedDuration;
  final String deliveryNote;
  final String cancelReason;
  final String status;
  final int offersCount;
  final bool hasReview;
  final List<RequestOfferModel> offers;
  final String createdAt;

  ServiceRequestModel({
    required this.id,
    required this.requesterId,
    required this.requesterName,
    required this.categoryId,
    required this.categoryName,
    required this.categoryNameEn,
    this.assignedProviderId,
    this.assignedProviderName,
    required this.title,
    required this.details,
    required this.address,
    required this.governorate,
    required this.district,
    required this.city,
    this.latitude,
    this.longitude,
    this.distanceKm,
    required this.preferredDate,
    required this.bookingSlot,
    required this.pricingType,
    this.currency = 'USD',
    this.deliveryMode = 'onsite',
    required this.budget,
    required this.agreedPrice,
    required this.agreedDuration,
    required this.deliveryNote,
    this.cancelReason = '',
    required this.status,
    required this.offersCount,
    required this.hasReview,
    this.offers = const [],
    required this.createdAt,
  });

  factory ServiceRequestModel.fromJson(Map<String, dynamic> json) {
    final rawOffers = json['offers'] as List<dynamic>? ?? const [];
    return ServiceRequestModel(
      id: (json['id'] as num).toInt(),
      requesterId: (json['requesterId'] as num?)?.toInt() ?? 0,
      requesterName: json['requesterName']?.toString() ?? '',
      categoryId: (json['categoryId'] as num?)?.toInt() ?? 0,
      categoryName: json['categoryName']?.toString() ?? '',
      categoryNameEn: json['categoryNameEn']?.toString() ?? '',
      assignedProviderId: (json['assignedProviderId'] as num?)?.toInt(),
      assignedProviderName: json['assignedProviderName']?.toString(),
      title: json['title']?.toString() ?? '',
      details: json['details']?.toString() ?? '',
      address: json['address']?.toString() ?? '',
      governorate: json['governorate']?.toString() ?? '',
      district: json['district']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      latitude: (json['latitude'] as num?)?.toDouble(),
      longitude: (json['longitude'] as num?)?.toDouble(),
      distanceKm: (json['distanceKm'] as num?)?.toDouble(),
      preferredDate: json['preferredDate']?.toString() ?? '',
      bookingSlot: json['bookingSlot']?.toString() ?? '',
      pricingType: json['pricingType']?.toString() ?? 'negotiable',
      currency: json['currency']?.toString() ?? 'USD',
      deliveryMode: json['deliveryMode']?.toString() ?? 'onsite',
      budget: (json['budget'] as num?)?.toDouble() ?? 0,
      agreedPrice: (json['agreedPrice'] as num?)?.toDouble() ?? 0,
      agreedDuration: json['agreedDuration']?.toString() ?? '',
      deliveryNote: json['deliveryNote']?.toString() ?? '',
      cancelReason: json['cancelReason']?.toString() ?? '',
      status: json['status']?.toString() ?? 'open',
      offersCount: (json['offersCount'] as num?)?.toInt() ?? rawOffers.length,
      hasReview: json['hasReview'] == true,
      offers: rawOffers.map((e) => RequestOfferModel.fromJson(e as Map<String, dynamic>)).toList(),
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class ConversationThreadModel {
  final int requestId;
  final String title;
  final String status;
  final String city;
  final String requesterName;
  final String? assignedProviderName;
  final int messageCount;
  final String? lastMessageAt;

  ConversationThreadModel({
    required this.requestId,
    required this.title,
    required this.status,
    required this.city,
    required this.requesterName,
    this.assignedProviderName,
    required this.messageCount,
    this.lastMessageAt,
  });

  factory ConversationThreadModel.fromJson(Map<String, dynamic> json) {
    return ConversationThreadModel(
      requestId: (json['requestId'] as num).toInt(),
      title: json['title']?.toString() ?? '',
      status: json['status']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      requesterName: json['requesterName']?.toString() ?? '',
      assignedProviderName: json['assignedProviderName']?.toString(),
      messageCount: (json['messageCount'] as num?)?.toInt() ?? 0,
      lastMessageAt: json['lastMessageAt']?.toString(),
    );
  }
}

class UnifiedConversationModel {
  final int id;
  final String contextType;
  final int? requestId;
  final int? serviceId;
  final bool isAgreed;
  final int clientId;
  final int providerId;
  final String clientName;
  final String providerName;
  final String? serviceTitle;
  final String? requestTitle;
  final int messageCount;

  UnifiedConversationModel({
    required this.id,
    required this.contextType,
    this.requestId,
    this.serviceId,
    required this.isAgreed,
    required this.clientId,
    required this.providerId,
    required this.clientName,
    required this.providerName,
    this.serviceTitle,
    this.requestTitle,
    required this.messageCount,
  });

  factory UnifiedConversationModel.fromJson(Map<String, dynamic> json) {
    return UnifiedConversationModel(
      id: (json['id'] as num).toInt(),
      contextType: json['contextType']?.toString() ?? 'inquiry',
      requestId: (json['requestId'] as num?)?.toInt(),
      serviceId: (json['serviceId'] as num?)?.toInt(),
      isAgreed: json['isAgreed'] == true || json['isAgreed'] == 1,
      clientId: (json['clientId'] as num?)?.toInt() ?? 0,
      providerId: (json['providerId'] as num?)?.toInt() ?? 0,
      clientName: json['clientName']?.toString() ?? '',
      providerName: json['providerName']?.toString() ?? '',
      serviceTitle: json['serviceTitle']?.toString(),
      requestTitle: json['requestTitle']?.toString(),
      messageCount: (json['messageCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class ChatMessageModel {
  final int id;
  final int requestId;
  final int? conversationId;
  final int senderId;
  final String senderName;
  final String msgType;
  final String content;
  final double? latitude;
  final double? longitude;
  final int? mediaFileId;
  final String createdAt;

  ChatMessageModel({
    required this.id,
    required this.requestId,
    this.conversationId,
    required this.senderId,
    required this.senderName,
    required this.msgType,
    required this.content,
    this.latitude,
    this.longitude,
    this.mediaFileId,
    required this.createdAt,
  });

  bool get isImage => msgType == 'image';
  bool get isFile => msgType == 'file';

  factory ChatMessageModel.fromJson(Map<String, dynamic> json) {
    return ChatMessageModel(
      id: (json['id'] as num).toInt(),
      requestId: (json['requestId'] as num?)?.toInt() ?? 0,
      conversationId: (json['conversationId'] as num?)?.toInt(),
      senderId: (json['senderId'] as num).toInt(),
      senderName: json['senderName']?.toString() ?? '',
      msgType: json['msgType']?.toString() ?? 'text',
      content: json['content']?.toString() ?? '',
      latitude: (json['latitude'] as num?)?.toDouble(),
      longitude: (json['longitude'] as num?)?.toDouble(),
      mediaFileId: (json['mediaFileId'] as num?)?.toInt(),
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class ProviderDirectoryModel {
  final int id;
  final String fullName;
  final String specialty;
  final String bio;
  final String governorate;
  final String district;
  final String city;
  final String workMode;
  final int experienceYears;
  final String blueBadgeStatus;
  final bool hasBlueBadge;
  final int commitmentScore;
  final int completedOrdersCount;
  final bool isVerified;
  final double averageRating;
  final int totalReviews;
  final int portfolioCount;
  final int servicesCount;
  final double? distanceKm;

  ProviderDirectoryModel({
    required this.id,
    required this.fullName,
    required this.specialty,
    required this.bio,
    required this.governorate,
    required this.district,
    required this.city,
    required this.workMode,
    required this.experienceYears,
    required this.blueBadgeStatus,
    required this.hasBlueBadge,
    required this.commitmentScore,
    required this.completedOrdersCount,
    required this.isVerified,
    required this.averageRating,
    required this.totalReviews,
    required this.portfolioCount,
    required this.servicesCount,
    this.distanceKm,
  });

  factory ProviderDirectoryModel.fromJson(Map<String, dynamic> json) {
    final bb = json['blueBadgeStatus']?.toString() ?? 'none';
    return ProviderDirectoryModel(
      id: (json['id'] as num).toInt(),
      fullName: json['fullName']?.toString() ?? '',
      specialty: json['specialty']?.toString() ?? '',
      bio: json['bio']?.toString() ?? '',
      governorate: json['governorate']?.toString() ?? '',
      district: json['district']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      workMode: json['workMode']?.toString() ?? 'both',
      experienceYears: (json['experienceYears'] as num?)?.toInt() ?? 1,
      blueBadgeStatus: bb,
      hasBlueBadge: json['hasBlueBadge'] == true || bb == 'active',
      commitmentScore: (json['commitmentScore'] as num?)?.toInt() ?? 100,
      completedOrdersCount: (json['completedOrdersCount'] as num?)?.toInt() ?? 0,
      isVerified: json['isVerified'] == true || json['isVerified'] == 1,
      averageRating: (json['averageRating'] as num?)?.toDouble() ?? 0,
      totalReviews: (json['totalReviews'] as num?)?.toInt() ?? 0,
      portfolioCount: (json['portfolioCount'] as num?)?.toInt() ?? 0,
      servicesCount: (json['servicesCount'] as num?)?.toInt() ?? 0,
      distanceKm: (json['distanceKm'] as num?)?.toDouble(),
    );
  }
}

class PortfolioItemModel {
  final int id;
  final String title;
  final String description;
  final int? categoryId;
  final String? categoryName;
  final String externalUrl;
  final int? mediaFileId;
  final String completedLabel;
  final String createdAt;

  PortfolioItemModel({
    required this.id,
    required this.title,
    required this.description,
    this.categoryId,
    this.categoryName,
    required this.externalUrl,
    this.mediaFileId,
    required this.completedLabel,
    required this.createdAt,
  });

  factory PortfolioItemModel.fromJson(Map<String, dynamic> json) {
    return PortfolioItemModel(
      id: (json['id'] as num).toInt(),
      title: json['title']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      categoryId: (json['categoryId'] as num?)?.toInt(),
      categoryName: json['categoryName']?.toString(),
      externalUrl: json['externalUrl']?.toString() ?? '',
      mediaFileId: (json['mediaFileId'] as num?)?.toInt(),
      completedLabel: json['completedLabel']?.toString() ?? '',
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class PlatformPolicyModel {
  final String monetizationPhase;
  final double blueBadgeFeeYer;
  final double blueBadgeFeeUsd;
  final double blueBadgeFeeSar;
  final double subscriptionMonthlyYer;
  final double subscriptionMonthlyUsd;
  final bool requireServiceModeration;
  final List<Map<String, dynamic>> localPaymentAccounts;

  PlatformPolicyModel({
    this.monetizationPhase = 'LAUNCH_FREE',
    this.blueBadgeFeeYer = 500,
    this.blueBadgeFeeUsd = 1,
    this.blueBadgeFeeSar = 4,
    this.subscriptionMonthlyYer = 500,
    this.subscriptionMonthlyUsd = 1,
    this.requireServiceModeration = false,
    this.localPaymentAccounts = const [],
  });

  factory PlatformPolicyModel.fromJson(Map<String, dynamic> json) {
    final rawAcc = json['localPaymentAccounts'] as List<dynamic>? ?? const [];
    return PlatformPolicyModel(
      monetizationPhase: json['monetizationPhase']?.toString() ?? 'LAUNCH_FREE',
      blueBadgeFeeYer: (json['blueBadgeFeeYer'] as num?)?.toDouble() ?? 500,
      blueBadgeFeeUsd: (json['blueBadgeFeeUsd'] as num?)?.toDouble() ?? 1,
      blueBadgeFeeSar: (json['blueBadgeFeeSar'] as num?)?.toDouble() ?? 4,
      subscriptionMonthlyYer: (json['subscriptionMonthlyYer'] as num?)?.toDouble() ?? 500,
      subscriptionMonthlyUsd: (json['subscriptionMonthlyUsd'] as num?)?.toDouble() ?? 1,
      requireServiceModeration: json['requireServiceModeration'] == true,
      localPaymentAccounts: rawAcc.map((e) => Map<String, dynamic>.from(e as Map)).toList(),
    );
  }
}

class SubscriptionPlanModel {
  final int id;
  final String code;
  final String nameAr;
  final String nameEn;
  final double priceMonthly;
  final double priceYer;
  final double priceSar;
  final String billingCycle;
  final int maxOffersPerMonth;
  final int maxServices;
  final String descriptionAr;
  final String descriptionEn;

  SubscriptionPlanModel({
    required this.id,
    required this.code,
    required this.nameAr,
    required this.nameEn,
    required this.priceMonthly,
    this.priceYer = 0,
    this.priceSar = 0,
    this.billingCycle = 'monthly',
    required this.maxOffersPerMonth,
    required this.maxServices,
    required this.descriptionAr,
    required this.descriptionEn,
  });

  factory SubscriptionPlanModel.fromJson(Map<String, dynamic> json) {
    return SubscriptionPlanModel(
      id: (json['id'] as num).toInt(),
      code: json['code']?.toString() ?? '',
      nameAr: json['nameAr']?.toString() ?? '',
      nameEn: json['nameEn']?.toString() ?? '',
      priceMonthly: (json['priceMonthly'] as num?)?.toDouble() ?? 0,
      priceYer: (json['priceYer'] as num?)?.toDouble() ?? 0,
      priceSar: (json['priceSar'] as num?)?.toDouble() ?? 0,
      billingCycle: json['billingCycle']?.toString() ?? 'monthly',
      maxOffersPerMonth: (json['maxOffersPerMonth'] as num?)?.toInt() ?? 5,
      maxServices: (json['maxServices'] as num?)?.toInt() ?? 2,
      descriptionAr: json['descriptionAr']?.toString() ?? '',
      descriptionEn: json['descriptionEn']?.toString() ?? '',
    );
  }
}

class AdModel {
  final int id;
  final String titleAr;
  final String titleEn;
  final String subtitleAr;
  final String subtitleEn;
  final String targetCity;
  final String badgeText;
  final String colorHex;
  final int? linkServiceId;

  AdModel({
    required this.id,
    required this.titleAr,
    required this.titleEn,
    required this.subtitleAr,
    required this.subtitleEn,
    required this.targetCity,
    required this.badgeText,
    required this.colorHex,
    this.linkServiceId,
  });

  factory AdModel.fromJson(Map<String, dynamic> json) {
    return AdModel(
      id: (json['id'] as num).toInt(),
      titleAr: json['titleAr']?.toString() ?? '',
      titleEn: json['titleEn']?.toString() ?? '',
      subtitleAr: json['subtitleAr']?.toString() ?? '',
      subtitleEn: json['subtitleEn']?.toString() ?? '',
      targetCity: json['targetCity']?.toString() ?? 'الكل',
      badgeText: json['badgeText']?.toString() ?? '',
      colorHex: json['colorHex']?.toString() ?? '#1B6B3E',
      linkServiceId: (json['linkServiceId'] as num?)?.toInt(),
    );
  }
}

class NotificationModel {
  final int id;
  final String title;
  final String body;
  final String type;
  final int? referenceId;
  final bool isRead;
  final String createdAt;

  NotificationModel({
    required this.id,
    required this.title,
    required this.body,
    required this.type,
    this.referenceId,
    required this.isRead,
    required this.createdAt,
  });

  factory NotificationModel.fromJson(Map<String, dynamic> json) {
    return NotificationModel(
      id: (json['id'] as num).toInt(),
      title: json['title']?.toString() ?? '',
      body: json['body']?.toString() ?? '',
      type: json['type']?.toString() ?? '',
      referenceId: (json['referenceId'] as num?)?.toInt(),
      isRead: json['isRead'] == true,
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}
