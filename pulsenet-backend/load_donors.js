const fs = require('fs');
const csv = require('csv-parser');

function loadDonorsFromCSV(filepath) {
  return new Promise((resolve, reject) => {
    const donors = [];
    fs.createReadStream(filepath)
      .pipe(csv())
      .on('data', (row) => {
        // Convert fields to proper types if needed
        donors.push({
          donor_id: Number(row.donor_id),
          full_name: row.full_name,
          blood_group: row.blood_group,
          latitude: Number(row.latitude),
          longitude: Number(row.longitude),
          available: row.available === 'true',
          response_score: Number(row.response_score),
          phone: row.phone,
          area: row.area,
          created_at: row.created_at,
        });
      })
      .on('end', () => {
        console.log(`Loaded ${donors.length} donors from CSV.`);
        resolve(donors);
      })
      .on('error', (err) => {
        reject(err);
      });
  });
}

module.exports = loadDonorsFromCSV;
