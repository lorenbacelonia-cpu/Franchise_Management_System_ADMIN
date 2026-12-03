
export type VehicleCategory = 'Tricycle' | 'Pedicab';

export type FranchiseStatus = 'Active' | 'Pending Renewal' | 'Deactivated' | 'Under Review' | 'Expired' | 'Suspended';

export type ViolationStatus = 'Pending' | 'Under Investigation' | 'Settled' | 'Dismissed';

export type ComplaintStatus = 'Pending' | 'Under Investigation' | 'Resolved' | 'Dismissed';

export interface FareMatrixItem {
  id?: string;
  destination: string;
  regularFare: string;
  studentFare: string;
  seniorPwdFare: string;
  discountedFare?: string;
}

export interface FranchiseRecord {
  id: string;
  applicationNo?: string;
  cityPlateNumber: string;
  mtopNumber: string; // alias
  plateNumber: string;
  vehicleCategory: VehicleCategory;

  // Owner fields from form
  ownerLastName?: string;
  ownerFirstName?: string;
  ownerMiddleName?: string;
  ownerName?: string;
  ownerContact?: string;
  ownerAddress?: string;
  age?: string;
  beneficiaryName?: string;
  beneficiaryAddress?: string;

  // Operator fields (synced with owner for backward-compatibility)
  operatorLastName?: string;
  operatorFirstName?: string;
  operatorMiddleName?: string;
  operatorName: string;
  operatorContact?: string;
  operatorAddress?: string;
  operatorEmail?: string;
  residentialAddress?: string;

  // Contact / Gmail (Optional)
  email?: string;
  gmail?: string;

  // Driver fields from form
  driverLastName?: string;
  driverFirstName?: string;
  driverMiddleName?: string;
  driverName: string;
  driverAddress?: string;
  driverLicenseNo?: string;
  licenseExpiry?: string;
  driverContact?: string;
  driverEmail?: string;
  driverPhoto?: string;

  // Vehicle unit fields
  makeModel?: string;
  modelMake?: string;
  color?: string;
  engineNumber?: string;
  chassisNumber?: string;

  // Franchise & route details
  registrationDate?: string;
  expirationDate: string;
  status: FranchiseStatus;
  routeParada?: string;
  touristGuide?: string;
  availability?: string;
  fareMatrix?: FareMatrixItem[];
  standardFare?: string;

  // Badge & tracking
  qrCodeData: string;
  violationsCount: number;
  documentsVerified?: boolean;
  hasPermanentQr?: boolean;
  qrGeneratedDate?: string;

  // Official Receipt & Payment Details
  receiptNumber?: string;
  orNumber?: string;
  paymentDate?: string;
  amountPaid?: string | number;

  // History of operator & driver name changes for review
  nameChangeHistory?: Array<{
    id: string;
    previousOperatorName: string;
    newOperatorName: string;
    previousDriverName: string;
    newDriverName: string;
    changedAt: string;
    changedBy?: string;
  }>;

  // Complete log of driver/operator previous transactions & updates
  transactionHistory?: FranchiseTransactionItem[];
}

export interface FranchiseTransactionItem {
  id: string;
  type: 'Registration' | 'Renewal' | 'Information Edit' | 'Driver Change' | 'Operator Change' | 'Status Update' | 'Fee Payment';
  description: string;
  date: string;
  processedBy?: string;
  applicationNo?: string;
  orNumber?: string;
  amountPaid?: number | string;
  paymentPurpose?: string;
  details?: Record<string, any>;
}

export interface ViolationRecord {
  id: string;
  franchiseId: string;
  cityPlateNumber: string;
  mtopNumber: string;
  plateNumber: string;
  operatorName: string;
  driverName: string;
  violationType: string;
  location: string;
  fineAmount: number;
  enforcerName: string;
  reportedBy?: string; // Citizen reporter username e.g. "andrie30311"
  dateSubmitted: string;
  remarks: string;
  status: ViolationStatus;
  evidenceImage?: string;
  evidenceFilename?: string;
  vehicleCategory?: VehicleCategory;
}

export interface DocumentItem {
  id: string;
  title: string;
  type: string;
  verified: boolean;
}

export interface PendingReview {
  id: string;
  applicantName: string;
  vehicleCategory: VehicleCategory;
  dateSubmitted: string;
  applicationType: 'New Registration' | 'Renewal' | 'Ownership Transfer';
  contactNumber: string;
  address: string;
  cityPlateAssigned: string;
  mtopAssigned: string;
  receiptNumber?: string;
  orNumber?: string;
  amountPaid?: string | number;
  documents: DocumentItem[];
  status: 'Pending Document Review' | 'Approved' | 'Rejected';
  reviewNotes?: string;
}

export interface ComplaintChatMessage {
  id: string;
  sender: 'complainant' | 'admin';
  senderName: string;
  message: string;
  timestamp: string;
  image?: string;
  filename?: string;
}

export interface PassengerComplaint {
  id: string;
  complainantName: string;
  contactNumber: string;
  cityPlateNumber: string;
  mtopNumber: string;
  vehicleCategory?: VehicleCategory;
  incidentDate: string;
  issueType: string;
  description: string;
  evidenceImage?: string;
  evidenceFilename?: string;
  status: ComplaintStatus;
  adminRemarks?: string;
  adminResponse?: string;
  chatMessages?: ComplaintChatMessage[];
}

export interface MobileNotification {
  id?: string;
  recipient_type: 'passenger' | 'enforcer' | 'all';
  recipient_username?: string;
  title: string;
  message: string;
  record_type?: 'violation' | 'complaint' | 'review' | 'general';
  record_id?: string;
  plate_number?: string;
  status?: string;
  is_read?: boolean;
  created_at?: string;
}

export interface AdminUser {
  adminId: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  password?: string;
}

export interface AdminAccount {
  adminId: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  password?: string;
  createdAt?: string;
}

export interface PassengerAccount {
  id: string;
  username: string;
  fullname: string;
  createdAt?: string;
  status?: 'Active' | 'Restricted';
}

export interface EnforcerAccount {
  id?: string;
  badgeNumber: string; // e.g. ENF-2026-101
  name: string;
  email?: string;
  contactNumber?: string;
  assignedArea?: string;
  password?: string;
  createdAt?: string;
  createdBy?: string;
  status: 'Active' | 'Inactive' | 'Restricted';
}

export interface DeletionLog {
  id: string;
  recordType: 'Passenger Complaint' | 'Violation Citation' | 'Franchise Record';
  itemTitle: string;
  cityPlateNumber: string;
  vehicleCategory: VehicleCategory;
  issueOrViolationType: string;
  deletedBy: string;
  deletedByEmail?: string;
  deletedAt: string;
  originalRecordDetails?: any;
  reason?: string;
}

export interface AdminActivityLog {
  id: string;
  adminId: string;
  adminName: string;
  action: string;
  details?: string;
  module?: string;
  category?: 'Auth' | 'Franchise' | 'Violation' | 'Complaint' | 'User' | 'System';
  createdAt: string; // ISO string
}

export type ActiveModule =
  | 'overview'
  | 'register'
  | 'renewal'
  | 'qr_scanner'
  | 'driver_registry'
  | 'franchise_records'
  | 'reports'
  | 'violation_entry'
  | 'system_access'
  | 'account';

