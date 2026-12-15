/// The four activity categories, spelled exactly as the owner wrote them. The
/// live list comes from GET /public/categories; this map is the offline
/// fallback and the spelling guard the test checks. Codes must match the API:
/// barber, women_salon, makeup, care.
const kActivityFallback = <String, String>{
  'barber': 'حلاق رجالي',
  'women_salon': 'كوافير حريمي',
  'makeup': 'ميكب أرتيست',
  'care': 'العناية والتجميل',
};
