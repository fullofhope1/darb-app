const express = require('express');
const { getDb } = require('../db/database');

const router = express.Router();

const STRUCTURED_LOCATIONS = [
  {
    country: 'اليمن',
    countryEn: 'Yemen',
    governorates: [
      { nameAr: 'أمانة العاصمة صنعاء', nameEn: 'Sanaa Capital', city: 'صنعاء', lat: 15.3694, lng: 44.1910, districts: ['السبعين', 'الوحدة', 'معين', 'التحرير', 'شعوب', 'الصافية'] },
      { nameAr: 'عدن', nameEn: 'Aden', city: 'عدن', lat: 12.7855, lng: 45.0187, districts: ['خور مكسر', 'المنصورة', 'كريتر', 'الشيخ عثمان', 'المعلا', 'التواهي'] },
      { nameAr: 'إب', nameEn: 'Ibb', city: 'إب', lat: 13.9667, lng: 44.1833, districts: ['الظهار', 'المشنة', 'جبلة', 'يريم', 'العدين', 'السدة'] },
      { nameAr: 'تعز', nameEn: 'Taiz', city: 'تعز', lat: 13.5779, lng: 44.0170, districts: ['القاهرة', 'المظفر', 'صالة', 'التربة', 'الحوبان'] },
      { nameAr: 'حضرموت', nameEn: 'Hadhramaut', city: 'المكلا', lat: 14.5425, lng: 49.1242, districts: ['المكلا', 'سيئون', 'تريم', 'الشحر', 'القطن'] },
      { nameAr: 'الحديدة', nameEn: 'Al Hudaydah', city: 'الحديدة', lat: 14.7979, lng: 42.9545, districts: ['الحالي', 'الحوك', 'الميناء', 'باجل', 'زبيد'] },
      { nameAr: 'ذمار', nameEn: 'Dhamar', city: 'ذمار', lat: 14.5426, lng: 44.4051, districts: ['مدينة ذمار', 'معبر', 'عنس', 'جهران'] },
      { nameAr: 'مأرب', nameEn: 'Marib', city: 'مأرب', lat: 15.4622, lng: 45.3264, districts: ['مدينة مأرب', 'الوادي', 'صرواح'] },
      { nameAr: 'البيضاء', nameEn: 'Al Bayda', city: 'البيضاء', lat: 13.9852, lng: 45.5727, districts: ['مدينة البيضاء', 'رداع', 'مكيراس'] },
      { nameAr: 'حجة', nameEn: 'Hajjah', city: 'حجة', lat: 15.6915, lng: 43.6050, districts: ['مدينة حجة', 'عبس', 'حرض'] },
      { nameAr: 'لحج', nameEn: 'Lahij', city: 'الحوطة', lat: 13.0567, lng: 44.8819, districts: ['الحوطة', 'تبن', 'ردفان'] },
      { nameAr: 'أبين', nameEn: 'Abyan', city: 'زنجبار', lat: 13.1287, lng: 45.3806, districts: ['زنجبار', 'خنفر', 'لودر'] },
      { nameAr: 'شبوة', nameEn: 'Shabwah', city: 'عتق', lat: 14.5377, lng: 46.8319, districts: ['عتق', 'بيحان', 'نصاب'] },
      { nameAr: 'المهرة', nameEn: 'Al Mahrah', city: 'الغيضة', lat: 16.2079, lng: 52.1760, districts: ['الغيضة', 'شحن', 'حصوين'] },
      { nameAr: 'الضالع', nameEn: 'Ad Dali', city: 'الضالع', lat: 13.6957, lng: 44.7314, districts: ['الضالع', 'قعطبة', 'دمت'] },
      { nameAr: 'عمران', nameEn: 'Amran', city: 'عمران', lat: 15.6594, lng: 43.9439, districts: ['عمران', 'خمر', 'ريده'] },
      { nameAr: 'صعدة', nameEn: 'Saada', city: 'صعدة', lat: 16.9402, lng: 43.7639, districts: ['صعدة', 'سحار'] },
      { nameAr: 'المحويت', nameEn: 'Al Mahwit', city: 'المحويت', lat: 15.4701, lng: 43.5448, districts: ['المحويت', 'شبام كوكبان'] },
      { nameAr: 'الجوف', nameEn: 'Al Jawf', city: 'الحزم', lat: 16.1667, lng: 44.7833, districts: ['الحزم', 'المتون'] },
      { nameAr: 'ريمة', nameEn: 'Raymah', city: 'الجبين', lat: 14.6833, lng: 43.7167, districts: ['الجبين', 'كسمة'] },
      { nameAr: 'سقطرى', nameEn: 'Socotra', city: 'حديبو', lat: 12.6488, lng: 54.0189, districts: ['حديبو', 'قلنسية'] },
    ],
  },
  {
    country: 'دولي / عن بُعد',
    countryEn: 'Global / Remote',
    governorates: [
      { nameAr: 'عن بُعد (رقمي)', nameEn: 'Remote (Digital)', city: 'عن بُعد', lat: null, lng: null, districts: ['أونلاين'] },
    ],
  },
];

router.get('/', (_req, res) => {
  const db = getDb();
  const categories = db.prepare(`
    SELECT c.id, c.name_ar AS nameAr, c.name_en AS nameEn,
           c.description_ar AS descriptionAr, c.description_en AS descriptionEn,
           c.icon_name AS iconName, c.is_sensitive AS isSensitive,
           (SELECT COUNT(*) FROM services s WHERE s.category_id = c.id AND s.is_active = 1) AS serviceCount,
           (SELECT COUNT(*) FROM service_requests sr WHERE sr.category_id = c.id AND sr.status = 'open') AS openRequestsCount,
           (SELECT COUNT(*) FROM provider_categories pc WHERE pc.category_id = c.id) AS providersCount
    FROM categories c
    WHERE c.is_active = 1
    ORDER BY c.id ASC
  `).all().map((c) => ({ ...c, isSensitive: Boolean(c.isSensitive) }));

  return res.json({ success: true, data: categories });
});

router.get('/locations', (_req, res) => {
  return res.json({ success: true, data: STRUCTURED_LOCATIONS });
});

module.exports = router;
