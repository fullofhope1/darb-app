class GeoPoint {
  constructor(latitude, longitude) {
    this.latitude = Number(latitude);
    this.longitude = Number(longitude);
    Object.freeze(this);
  }

  static fromNullable(lat, lng) {
    if (lat == null || lng == null || lat === '' || lng === '') return null;
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return null;
    if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return null;
    return new GeoPoint(nLat, nLng);
  }

  distanceKmTo(other) {
    if (!other) return null;
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(other.latitude - this.latitude);
    const dLng = toRad(other.longitude - this.longitude);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(this.latitude)) *
        Math.cos(toRad(other.latitude)) *
        Math.sin(dLng / 2) ** 2;
    const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(km * 10) / 10;
  }
}

module.exports = { GeoPoint };
