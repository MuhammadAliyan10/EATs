export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c * 1.25; // 1.25x multiplier for realistic road winding
}

export function calculateFee(
  distanceKm: number,
  baseFee: number,
  baseKm: number,
  extraPerKm: number,
  maxRadius: number
): number {
  if (distanceKm > maxRadius) {
    throw new Error(`Delivery distance (${distanceKm.toFixed(1)}km) exceeds maximum radius of ${maxRadius}km`);
  }

  if (distanceKm <= baseKm) {
    return baseFee;
  }

  const extraKm = distanceKm - baseKm;
  const rawFee = baseFee + (extraKm * extraPerKm);
  
  // Round to nearest 10
  return Math.round(rawFee / 10) * 10;
}
