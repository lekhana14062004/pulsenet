import math
from flask import Blueprint, request, jsonify
from models import db, Donor, RecipientRequest
from flask_jwt_extended import jwt_required, get_jwt_identity

data_bp = Blueprint('data', __name__, url_prefix='/api/data')

# Haversine formula to calculate distance in km
def haversine(lat1, lon1, lat2, lon2):
    lon1, lat1, lon2, lat2 = map(math.radians, [lon1, lat1, lon2, lat2])
    dlon = lon2 - lon1 
    dlat = lat2 - lat1 
    a = math.sin(dlat/2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon/2)**2
    c = 2 * math.asin(math.sqrt(a))
    r = 6371
    return c * r

# Create donor profile
@data_bp.route('/donor/profile', methods=['POST'])
@jwt_required()
def create_donor_profile():
    user_id = get_jwt_identity()
    data = request.get_json()
    if Donor.query.filter_by(user_id=user_id).first():
        return jsonify({'msg': 'Donor profile already exists'}), 409

    donor = Donor(
        user_id=user_id,
        full_name=data.get('full_name'),
        blood_group=data.get('blood_group'),
        phone=data.get('phone'),
        city=data.get('city'),
        latitude=data.get('latitude'),
        longitude=data.get('longitude'),
        available=True
    )
    db.session.add(donor)
    db.session.commit()
    return jsonify({'msg': 'Donor profile created'}), 201

# Submit recipient request
@data_bp.route('/recipient/request', methods=['POST'])
@jwt_required()
def submit_recipient_request():
    user_id = get_jwt_identity()
    data = request.get_json()
    request_obj = RecipientRequest(
        user_id=user_id,
        blood_group_needed=data.get('blood_group_needed'),
        hospital_name=data.get('hospital_name'),
        city=data.get('city'),
        latitude=data.get('latitude'),
        longitude=data.get('longitude'),
        urgency_level=data.get('urgency_level')
    )
    db.session.add(request_obj)
    db.session.commit()
    return jsonify({'msg': 'Recipient request submitted', 'request_id': request_obj.id}), 201

# Match donors based on blood group, availability, and distance
@data_bp.route('/match/<int:request_id>', methods=['GET'])
@jwt_required()
def match_donors(request_id):
    req = RecipientRequest.query.get(request_id)
    if not req:
        return jsonify({'msg': 'Request not found'}), 404

    donors = Donor.query.filter_by(blood_group=req.blood_group_needed, available=True).all()

    # Distance limit based on urgency
    max_distance_km = 2 if req.urgency_level == 'high' else 20

    matched = []
    for donor in donors:
        if None in (donor.latitude, donor.longitude, req.latitude, req.longitude):
            continue
        distance = haversine(donor.latitude, donor.longitude, req.latitude, req.longitude)
        if distance <= max_distance_km:
            matched.append({
                'full_name': donor.full_name,
                'phone': donor.phone,
                'blood_group': donor.blood_group,
                'city': donor.city,
                'distance_km': round(distance, 2)
            })

    if matched:
        return jsonify({'matched_donors': matched}), 200
    return jsonify({'msg': 'No matching donors within proximity found'}), 200
