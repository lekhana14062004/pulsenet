// matching.js

// Haversine formula to calculate distance between two lat/lon points in kilometers
function getDistance(lat1, lon1, lat2, lon2) {
  function toRad(x) { return x * Math.PI / 180; }
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Match donors to recipient request based on blood group & distance threshold
function matchDonors(donors, request) {
  const allowedDistanceKm = request.urgency_level === 'high' ? 2 : 20;

  return donors.filter(donor => {
    // Donor must be available & blood group must match
    if(!donor.available) return false;
    if(donor.blood_group !== request.blood_group_needed) return false;

    const dist = getDistance(request.latitude, request.longitude, donor.latitude, donor.longitude);
    // Attach distance to donor for frontend use
    donor.distance_km = dist.toFixed(2);

    return dist <= allowedDistanceKm;
  }).sort((a, b) => a.distance_km - b.distance_km); // closest first
}

module.exports = { getDistance, matchDonors };
