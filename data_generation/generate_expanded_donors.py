import csv
import random
from faker import Faker
from datetime import datetime, timedelta

fake = Faker()

# Blood groups with Rh factor distribution (approximate %)
blood_groups = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']
blood_group_probs = [0.38, 0.07, 0.34, 0.06, 0.09, 0.02, 0.03, 0.01]

lat_min, lat_max = 12.8, 13.1
lon_min, lon_max = 77.4, 77.7

areas = [
    "Koramangala", "Indiranagar", "Whitefield", "Jayanagar", "HSR Layout",
    "Marathahalli", "Malleshwaram", "Basavanagudi", "Rajajinagar", "BTM Layout"
]

def random_date(start, end):
    delta = end - start
    int_delta = delta.days * 86400 + delta.seconds
    random_second = random.randrange(int_delta)
    return start + timedelta(seconds=random_second)

def generate_phone_number():
    prefix = random.choice(['9','8','7','6'])
    return prefix + ''.join(random.choices('0123456789', k=9))

def generate_donors(num):
    donors = []
    start_date = datetime.now() - timedelta(days=365)
    end_date = datetime.now()
    for i in range(num):
        bg = random.choices(blood_groups, blood_group_probs)[0]
        lat = random.uniform(lat_min, lat_max)
        lon = random.uniform(lon_min, lon_max)
        available = random.choices([True, False], [0.7, 0.3])[0]
        response_score = round(random.uniform(0.5, 1.0), 2)
        area = random.choice(areas)
        created_at = random_date(start_date, end_date).strftime("%Y-%m-%d %H:%M:%S")
        donors.append({
            'donor_id': i + 1,
            'full_name': fake.name(),
            'blood_group': bg,
            'latitude': round(lat, 6),
            'longitude': round(lon, 6),
            'available': available,
            'response_score': response_score,
            'phone': generate_phone_number(),
            'area': area,
            'created_at': created_at
        })
    return donors

def save_to_csv(donors, filename='expanded_synthetic_donors_50k_with_rh.csv'):
    keys = donors[0].keys()
    with open(filename, 'w', newline='') as output_file:
        dict_writer = csv.DictWriter(output_file, keys)
        dict_writer.writeheader()
        dict_writer.writerows(donors)
    print(f"Saved {len(donors)} donors to {filename}")

if __name__ == '__main__':
    donors = generate_donors(50000)
    save_to_csv(donors)
