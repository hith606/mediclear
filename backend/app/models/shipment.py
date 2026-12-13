from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
from enum import Enum

class ShipmentStatus(str, Enum):
    CREATED = "Created"
    IN_TRANSIT = "In Transit"
    DELIVERED = "Delivered"
    RECALLED = "Recalled"

class GeoCoordinates(BaseModel):
    """WGS84 latitude/longitude point attached to shipment stops and routes."""
    lat: float
    lng: float

class TimelineEvent(BaseModel):
    """Single custody or live GPS checkpoint recorded along a shipment route."""
    action: str  # e.g., "Shipped", "Received", "Transit Update", "Recalled"
    actor_id: str
    actor_name: str
    role: str
    location: str
    coordinates: Optional[GeoCoordinates] = None
    signature_data: Optional[str] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class ShipmentBase(BaseModel):
    """Core shipment schema persisted in MongoDB, including optional From/To endpoints."""
    batch_number: str
    medicine_sku: str
    sender_id: str
    receiver_id: str
    status: ShipmentStatus = ShipmentStatus.CREATED
    serial_numbers: List[str] = []
    origin_location: Optional[str] = None
    origin_coordinates: Optional[GeoCoordinates] = None
    destination_location: Optional[str] = None
    destination_coordinates: Optional[GeoCoordinates] = None
    delivery_signature: Optional[str] = None
    signed_by: Optional[str] = None
    signed_at: Optional[datetime] = None

class ShipmentCreate(BaseModel):
    """Payload submitted when dispatching a shipment with From (location) and optional To destination."""
    batch_number: str
    receiver_id: str
    serial_numbers: List[str]
    location: str
    coordinates: Optional[GeoCoordinates] = None
    destination_location: Optional[str] = None
    destination_coordinates: Optional[GeoCoordinates] = None

class ShipmentResponse(ShipmentBase):
    id: str = Field(..., alias="_id")
    shipment_id: str
    timeline: List[TimelineEvent] = []
    created_at: datetime
    updated_at: datetime

    class Config:
        populate_by_name = True
        json_encoders = {
            datetime: lambda dt: dt.isoformat()
        }
