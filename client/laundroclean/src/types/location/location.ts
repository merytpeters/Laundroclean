export type DropOffPointPayload = {
    name: string;
    address: string;
}

export type UpdateDropOffPointPayload = Partial<DropOffPointPayload>;

export interface GetLocationParams {
    search?: string;
    isActive?: boolean;
}

export interface GetLocationListParams extends GetLocationParams {
    page?: number;
    limit?: number;
}

export type DropOffPointResponse = {
    id: string;
    name: string;
    address: string;
    lat?: number | null;
    lng?: number | null;
    isActive: boolean;
}

export type DropOffPointsResponse = DropOffPointResponse[];

export type ServiceAreaPayload = {
    name: string;
    latMin?: number;
    latMax?: number;
    lngMin?: number;
    lngMax?: number;
    pickupDeliveryFee?: number;
    pickupTripType?: DeliveryTripType;
}

export type DeliveryTripType = "SINGLE_TRIP" | "ROUND_TRIP";

export type UpdateServiceAreaPayload = Partial<ServiceAreaPayload>;

export type ServiceAreaResponse = {
    id: string;
    name: string;
    isActive: boolean;
    latMin?: number | null;
    latMax?: number | null;
    lngMin?: number | null;
    lngMax?: number | null;
    pickupDeliveryFee?: number | string;
    pickupTripType?: DeliveryTripType;
}

export type ResolveServiceAreaPayload = {
    address: string;
    deliveryType?: "PICK_UP" | "DROP_OFF";
}

export type ResolveServiceAreaResponse = {
    isCovered: boolean;
    serviceArea: ServiceAreaResponse | null;
    deliveryFee: number;
    pickupTripType: DeliveryTripType | null;
}

export type ServiceAreasResponse = ServiceAreaResponse[];

export type ValidServiceArea = ServiceAreaResponse & {
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
};

export type ValidDropoffPoint = DropOffPointResponse & {
  lat: number;
  lng: number;
};
