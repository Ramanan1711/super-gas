'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Camera,
  Building2,
  Truck,
  User,
  Lock,
  Phone,
  Edit2,
  FileBadge,
  ShieldCheck,
  CheckCircle2,
  Eye,
  Smartphone,
  RefreshCw,
  X,
  FileText,
  CreditCard,
  Check,
} from 'lucide-react';

interface DeliveryProfileScreenProps {
  onBack: () => void;
}

export default function DeliveryProfileScreen({ onBack }: DeliveryProfileScreenProps) {
  const [showEditContactModal, setShowEditContactModal] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showDocPreviewModal, setShowDocPreviewModal] = useState<string | null>(null);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('Profile information updated successfully');
  const [isSaving, setIsSaving] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setShowSuccessToast(true);
    setTimeout(() => setShowSuccessToast(false), 3200);
  };

  // Profile data from database
  const [driverName, setDriverName] = useState('');
  const [partnerCode, setPartnerCode] = useState('...');
  const [hubName, setHubName] = useState('—');
  const [joiningDateStr, setJoiningDateStr] = useState('—');
  const [dutyStatusLabel, setDutyStatusLabel] = useState('Active Duty');
  const [assignedVan, setAssignedVan] = useState('Assigned Van');
  const [vehicleReg, setVehicleReg] = useState('—');
  const [bloodGroup, setBloodGroup] = useState('—');
  const [dateOfBirth, setDateOfBirth] = useState('—');
  const [vehicleModel, setVehicleModel] = useState('Commercial Van');
  const [vehicleCapacity, setVehicleCapacity] = useState<number>(30);
  const [dlNumber, setDlNumber] = useState('On File');
  const [aadhaarNumber, setAadhaarNumber] = useState('On File');
  const [loginEmail, setLoginEmail] = useState('—');
  const [gender, setGender] = useState('—');
  const [dlValidity, setDlValidity] = useState('Not on file');
  const [dlValid, setDlValid] = useState(false);
  const [insuranceValidity, setInsuranceValidity] = useState('Not on file');
  const [insuranceValid, setInsuranceValid] = useState(false);
  const [insuranceNumber, setInsuranceNumber] = useState('Not on file');
  const [kycSummary, setKycSummary] = useState('0 Docs On File');
  const [docStatuses, setDocStatuses] = useState<{
    aadhaar: string;
    dl: string;
    rc: string;
    insurance: string;
  }>({
    aadhaar: 'Not Uploaded',
    dl: 'Not Uploaded',
    rc: 'Not Uploaded',
    insurance: 'Not Uploaded',
  });

  // Editable contact state
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');

  // Fetch live driver profile on mount
  useEffect(() => {
    async function loadDriverProfile() {
      try {
        const res = await fetch('/api/drivers/profile');
        if (!res.ok) return;
        const result = await res.json();
        if (result.success && result.data) {
          const p = result.data;
          if (p.name) setDriverName(p.name);
          if (p.partnerCode) {
            setPartnerCode(p.partnerCode);
            try {
              const savedPhoto = window.localStorage.getItem(`sg_driver_photo_${p.partnerCode}`);
              if (savedPhoto) setPhotoUrl(savedPhoto);
            } catch {
              // ignore storage error
            }
          }
          if (p.phone) setPrimaryPhone(p.phone);
          if (p.altPhone) setAltPhone(p.altPhone);
          if (p.user?.email) setLoginEmail(p.user.email);
          if (p.gender) setGender(p.gender);
          if (p.bloodGroup) setBloodGroup(p.bloodGroup);
          if (p.dateOfBirth) {
            const dob = new Date(p.dateOfBirth);
            if (!isNaN(dob.getTime())) {
              setDateOfBirth(
                dob.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
              );
            }
          }
          if (p.depot?.name) setHubName(p.depot.name);
          if (p.joiningDate) {
            const jd = new Date(p.joiningDate);
            if (!isNaN(jd.getTime())) {
              setJoiningDateStr(
                jd.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
              );
            }
          }
          if (p.status) {
            setDutyStatusLabel(String(p.status).replace(/_/g, ' '));
          }
          if (p.assignedVehicle?.regNumber) {
            setVehicleReg(p.assignedVehicle.regNumber);
            if (p.assignedVehicle.model) setVehicleModel(p.assignedVehicle.model);
            if (p.assignedVehicle.capacity) setVehicleCapacity(p.assignedVehicle.capacity);
            setAssignedVan(`${p.assignedVehicle.model || 'Fleet Van'} (${p.assignedVehicle.regNumber})`);
          }
          if (Array.isArray(p.documents)) {
            type DriverDoc = { type?: string; docNumber?: string; status?: string; validUntil?: string | null };
            const docs = p.documents as DriverDoc[];
            const dl = docs.find((d) => d.type === 'DRIVING_LICENSE');
            const aadhaar = docs.find((d) => d.type === 'AADHAAR');
            const rc = docs.find((d) => d.type === 'VEHICLE_RC' || d.type === 'RC');
            const ins = docs.find((d) => d.type === 'FLEET_INSURANCE' || d.type === 'INSURANCE' || d.type === 'VEHICLE_INSURANCE');

            if (dl?.docNumber) setDlNumber(dl.docNumber);
            if (aadhaar?.docNumber) setAadhaarNumber(aadhaar.docNumber);
            if (ins?.docNumber) setInsuranceNumber(ins.docNumber);

            const formatDocStatus = (doc?: DriverDoc) => {
              if (!doc?.status) return 'Not Uploaded';
              if (doc.status === 'VERIFIED') return 'Verified';
              if (doc.status === 'PENDING' || doc.status === 'PENDING_VERIFICATION') return 'Pending';
              if (doc.status === 'REJECTED') return 'Rejected';
              return doc.status;
            };

            setDocStatuses({
              aadhaar: formatDocStatus(aadhaar),
              dl: formatDocStatus(dl),
              rc: formatDocStatus(rc),
              insurance: formatDocStatus(ins),
            });

            const verifiedCount = docs.filter((d) => d.status === 'VERIFIED').length;
            setKycSummary(docs.length > 0 ? `${verifiedCount} of ${docs.length} Verified` : '0 Docs On File');

            if (dl?.validUntil) {
              const dt = new Date(dl.validUntil);
              if (!isNaN(dt.getTime())) {
                const isValid = dt.getTime() >= Date.now();
                setDlValid(isValid);
                setDlValidity(
                  `${dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} (${isValid ? 'Valid' : 'Expired'})`
                );
              }
            } else if (dl?.status === 'VERIFIED') {
              setDlValid(true);
              setDlValidity('Verified');
            }

            if (ins?.validUntil) {
              const dt = new Date(ins.validUntil);
              if (!isNaN(dt.getTime())) {
                const isActive = dt.getTime() >= Date.now();
                setInsuranceValid(isActive);
                setInsuranceValidity(
                  `${dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} (${isActive ? 'Active' : 'Expired'})`
                );
              }
            } else if (ins?.status === 'VERIFIED') {
              setInsuranceValid(true);
              setInsuranceValidity('Active');
            }
          }
          if (p.address) {
            const parts = p.address.split(',');
            if (parts.length > 2) {
              setAddressLine1(parts.slice(0, 2).join(',').trim());
              setAddressLine2(parts.slice(2).join(',').trim());
            } else {
              setAddressLine1(p.address);
            }
          }
        }
      } catch (err) {
        console.warn('Could not fetch driver profile from DB, using defaults:', err);
      }
    }

    loadDriverProfile();
  }, []);

  const saveProfileToServer = async () => {
    setIsSaving(true);
    try {
      const fullAddress = [addressLine1.trim(), addressLine2.trim()].filter(Boolean).join(', ');
      const cleanBloodGroup = bloodGroup.trim();
      const res = await fetch('/api/drivers/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: primaryPhone.trim(),
          altPhone: altPhone.trim() || null,
          ...(fullAddress.length >= 5 ? { address: fullAddress } : {}),
          ...(cleanBloodGroup && cleanBloodGroup !== '—' ? { bloodGroup: cleanBloodGroup } : {}),
        }),
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error?.message || 'Failed to update profile');
      }

      setShowEditContactModal(false);
      triggerToast('Profile and emergency contact updated successfully in database');
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error updating profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfileToServer();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'general');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to upload profile photo');
      }
      const uploadedUrl = json.data.fileUrl || json.data.url || json.data.signedUrl;
      setPhotoUrl(uploadedUrl);
      try {
        window.localStorage.setItem(`sg_driver_photo_${partnerCode}`, uploadedUrl);
      } catch {
        // ignore storage error
      }
      triggerToast('Profile photo uploaded successfully');
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Could not upload photo');
    }
  };

  const handleRequestVehicleSwap = async () => {
    try {
      const res = await fetch('/api/drivers/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'VEHICLE_SWAP',
          notes: `Current vehicle ${vehicleReg}`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to submit swap request');
      }
      triggerToast(json.data?.message || 'Vehicle swap request sent to Depot Yard Admin');
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Could not submit swap request');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setIsChangingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to update password');
      }
      setShowChangePasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      triggerToast('Password updated successfully');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Error updating password');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#F8FAFC] overflow-hidden">
      {/* Top Header */}
      <div className="shrink-0 px-4 pt-3 pb-3 bg-white border-b border-slate-100 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="p-1 -ml-1 text-slate-800 hover:text-black transition cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5 stroke-[2]" />
        </button>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">
          My Profile
        </h1>
      </div>

      {/* Toast notification */}
      {showSuccessToast && (
        <div className="bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 text-center flex items-center justify-center gap-1.5 shadow-md animate-in slide-in-from-top duration-200">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5 pb-8">
        {/* 1. Profile Hero Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs relative text-center">
          {/* Top Row Badges */}
          <div className="flex items-center justify-between w-full">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{dutyStatusLabel}</span>
            </span>
            <span className="bg-[#EEF2FF] text-slate-700 font-bold px-2.5 py-1 rounded-lg text-xs">
              ID: {partnerCode}
            </span>
          </div>

          {/* Avatar with Camera Icon */}
          <div className="relative inline-block mt-2">
            <div className="w-20 h-20 rounded-full bg-[#B30014] text-white font-black text-2xl flex items-center justify-center shadow-sm tracking-wide mx-auto overflow-hidden">
              {photoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={photoUrl} alt={driverName || 'Driver'} className="w-full h-full object-cover" />
              ) : (
                (driverName || 'DP').split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase()
              )}
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="w-6 h-6 rounded-full bg-white text-slate-700 border border-slate-200 shadow-xs absolute bottom-0 right-0 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
              aria-label="Upload profile photo"
            >
              <Camera className="w-3.5 h-3.5 stroke-[2]" />
            </button>
          </div>

          {/* Name & Hub */}
          <h2 className="text-xl font-black text-slate-900 tracking-tight mt-2.5">
            {driverName || 'Delivery Partner'}
          </h2>
          <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 font-medium mt-0.5">
            <Building2 className="w-3.5 h-3.5 text-[#BC0118]" />
            <span>{hubName}</span>
          </div>

          {/* Van Pill */}
          <div className="inline-flex items-center justify-center gap-1.5 bg-[#EEF2FF] text-slate-700 text-xs font-semibold px-3 py-1 rounded-full mt-2.5">
            <Truck className="w-3.5 h-3.5 text-slate-600 stroke-[2]" />
            <span>{assignedVan}</span>
          </div>
        </div>

        {/* 2. Personal Information Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 stroke-[2]" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Personal Information
            </h3>
          </div>

          {/* 2x2 Field Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-[#F0F3FF] rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-400 tracking-wider block">
                FULL NAME
              </span>
              <span className="text-xs font-bold text-slate-900 block mt-0.5">
                {driverName}
              </span>
            </div>

            <div className="bg-[#F0F3FF] rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-400 tracking-wider block">
                DATE OF BIRTH
              </span>
              <span className="text-xs font-bold text-slate-900 block mt-0.5">
                {dateOfBirth}
              </span>
            </div>

            <div className="bg-[#F0F3FF] rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-400 tracking-wider block">
                GENDER
              </span>
              <span className="text-xs font-bold text-slate-900 block mt-0.5">
                {gender}
              </span>
            </div>

            <div className="bg-[#F0F3FF] rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-400 tracking-wider block">
                BLOOD GROUP
              </span>
              <span className="text-xs font-bold text-red-600 block mt-0.5">
                {bloodGroup}
              </span>
            </div>
          </div>

          {/* Bottom Policy Notice */}
          <div className="flex items-start gap-1.5 pt-1 text-[11px] text-slate-500 font-normal leading-relaxed">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>Legal name revisions require government ID upload and Depot Admin re-approval.</span>
          </div>
        </div>

        {/* 3. Contact Information Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4 stroke-[2]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Contact Information
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowEditContactModal(true)}
              className="text-[#BC0118] text-xs font-bold hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Edit</span>
              <Edit2 className="w-3 h-3 stroke-[2.5]" />
            </button>
          </div>

          {/* Primary Mobile */}
          <div className="bg-[#F0F3FF] rounded-xl p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400 font-medium">Primary Mobile (OTP Login)</span>
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                <Check className="w-3 h-3 stroke-[2.5]" /> Verified
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900 mt-0.5">{primaryPhone || '—'}</p>
            <p className="text-[10px] text-slate-400 font-normal mt-0.5">Changes require OTP verification</p>
          </div>

          {/* Alternate Mobile */}
          <div className="bg-[#F0F3FF] rounded-xl p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400 font-medium">Alternate Mobile</span>
              <span className="text-[10px] text-slate-400 font-medium">Family Backup</span>
            </div>
            <p className="text-xs font-bold text-slate-900 mt-0.5">{altPhone || '—'}</p>
          </div>

          {/* Residential / Delivery Base */}
          <div className="bg-[#F0F3FF] rounded-xl p-3">
            <span className="text-[10px] text-slate-400 font-medium block">Residential / Delivery Base</span>
            <p className="text-xs font-bold text-slate-900 mt-0.5">{addressLine1 || '—'}</p>
            {addressLine2 && <p className="text-xs text-slate-700 font-bold mt-0.5">{addressLine2}</p>}
          </div>
        </div>

        {/* 4. Employment Information Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <FileBadge className="w-4 h-4 stroke-[2]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Employment Information
              </h3>
            </div>
            <span className="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">
              Admin Managed
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-400 font-medium">Partner ID</span>
              <span className="font-bold text-slate-900">{partnerCode}</span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-400 font-medium">Joining Date</span>
              <span className="font-bold text-slate-900">{joiningDateStr}</span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-400 font-medium">Assigned Depot</span>
              <span className="font-bold text-slate-900">{hubName}</span>
            </div>

            <div className="flex justify-between items-center py-1 border-b border-slate-50">
              <span className="text-slate-400 font-medium">Primary Beat</span>
              <span className="font-bold text-slate-900">{addressLine1 || 'Assigned Beat'}</span>
            </div>

            <div className="flex justify-between items-center py-1">
              <span className="text-slate-400 font-medium">Duty Status</span>
              <span className="font-bold text-emerald-700 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{dutyStatusLabel}</span>
              </span>
            </div>
          </div>
        </div>

        {/* 5. Assigned Vehicle Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4 stroke-[2]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Assigned Vehicle
              </h3>
            </div>
            <button
              type="button"
              onClick={handleRequestVehicleSwap}
              className="text-[#BC0118] text-xs font-bold hover:underline flex items-center gap-0.5 cursor-pointer"
            >
              <span>Request Swap</span>
              <span>→</span>
            </button>
          </div>

          {/* Vehicle Box */}
          <div className="bg-[#F0F3FF] rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 tracking-wider">FLEET UNIT</span>
              <span className="font-black text-slate-900 text-xs">{vehicleReg}</span>
            </div>

            <div>
              <p className="font-black text-slate-900 text-sm">{vehicleModel}</p>
              <p className="text-[11px] text-slate-500 font-normal mt-0.5">Commercial Van • {vehicleCapacity} Cylinder Payload</p>
            </div>

            <div className="pt-2 border-t border-slate-200/60 space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Driving Licence:</span>
                <span className="font-bold text-slate-900">{dlNumber}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Licence Validity:</span>
                <span className={`font-bold flex items-center gap-1 ${dlValid ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {dlValid && <Check className="w-3 h-3 stroke-[2.5]" />} {dlValidity}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Fleet Insurance:</span>
                <span className={`font-bold flex items-center gap-1 ${insuranceValid ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {insuranceValid && <Check className="w-3 h-3 stroke-[2.5]" />} {insuranceValidity}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-1.5 text-[11px] text-slate-500 font-normal leading-relaxed">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>Vehicle transfers require mandatory depot yard physical inspection before dispatch.</span>
          </div>
        </div>

        {/* 6. Documents & KYC Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 stroke-[2]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Documents & KYC
              </h3>
            </div>
            <span className="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded-full">
              {kycSummary}
            </span>
          </div>

          <div className="space-y-2">
            {/* Item 1: Identity Proof */}
            <div className="bg-[#F0F3FF] rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-slate-600 shadow-2xs">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 leading-tight">Identity Proof (Aadhaar)</p>
                  <p className="text-[10px] text-slate-400">{aadhaarNumber}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  docStatuses.aadhaar === 'Verified'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  {docStatuses.aadhaar}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDocPreviewModal('Identity Proof (Aadhaar)')}
                  className="p-1 text-slate-500 hover:text-black cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Item 2: Driving License */}
            <div className="bg-[#F0F3FF] rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-slate-600 shadow-2xs">
                  <FileBadge className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 leading-tight">Commercial Driving License</p>
                  <p className="text-[10px] text-slate-400">{dlNumber}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  docStatuses.dl === 'Verified'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  {docStatuses.dl}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDocPreviewModal('Commercial Driving License')}
                  className="p-1 text-slate-500 hover:text-black cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Item 3: Vehicle RC */}
            <div className="bg-[#F0F3FF] rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-slate-600 shadow-2xs">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 leading-tight">Vehicle RC Certificate</p>
                  <p className="text-[10px] text-slate-400">{vehicleReg}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  docStatuses.rc === 'Verified'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  {docStatuses.rc}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDocPreviewModal('Vehicle RC Certificate')}
                  className="p-1 text-slate-500 hover:text-black cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Item 4: Fleet Insurance */}
            <div className="bg-[#F0F3FF] rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-slate-600 shadow-2xs">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 leading-tight">Fleet Insurance Policy</p>
                  <p className="text-[10px] text-slate-400">{insuranceNumber}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  docStatuses.insurance === 'Verified'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  {docStatuses.insurance}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDocPreviewModal('Fleet Insurance Policy')}
                  className="p-1 text-slate-500 hover:text-black cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 7. Account & Security Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 stroke-[2]" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Account & Security
            </h3>
          </div>

          {/* Email / Device Box */}
          <div className="bg-[#F0F3FF] rounded-xl p-3 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 font-medium block">Registered Login Mail / Id</span>
              <p className="text-xs font-bold text-slate-900 mt-0.5">{loginEmail}</p>
            </div>
            <Smartphone className="w-4 h-4 text-slate-400" />
          </div>

          {/* Password Box */}
          <div className="bg-[#F0F3FF] rounded-xl p-3 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 font-medium block">Portal Access Password</span>
              <p className="text-xs font-bold text-slate-900 mt-0.5 tracking-wider">••••••••••••</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPasswordError(null);
                setShowChangePasswordModal(true);
              }}
              className="text-[#BC0118] text-xs font-bold hover:underline cursor-pointer"
            >
              Change
            </button>
          </div>

          {/* Session Details */}
          <div className="pt-1 space-y-1.5 text-xs">
            <div className="flex justify-between items-center text-slate-500">
              <span>Active Session Login:</span>
              <span className="font-bold text-slate-900">Active Session</span>
            </div>
            <div className="flex justify-between items-center text-slate-500">
              <span>Depot Terminal:</span>
              <span className="font-bold text-slate-900">{hubName}</span>
            </div>
            <div className="flex justify-between items-center text-slate-500">
              <span>Security Token:</span>
              <span className="font-bold text-emerald-700">SSL v3 Verified</span>
            </div>
          </div>
        </div>

        {/* 8. Bottom Action Button: Update Profile Details */}
        <div className="pt-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={saveProfileToServer}
            className="w-full bg-[#BC0118] hover:bg-red-800 active:scale-98 disabled:opacity-60 text-white font-bold text-xs py-3.5 rounded-xl flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 stroke-[2.2] ${isSaving ? 'animate-spin' : ''}`} />
            <span>{isSaving ? 'Saving Profile...' : 'Update Profile Details'}</span>
          </button>
        </div>
      </div>

      {/* Edit Contact Modal */}
      {showEditContactModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="w-full max-w-[390px] bg-white rounded-3xl p-5 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Edit Contact Information</h3>
              <button
                type="button"
                onClick={() => setShowEditContactModal(false)}
                className="p-1 text-slate-400 hover:text-black cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveContact} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-700 font-bold block mb-1">Primary Mobile (OTP)</label>
                <input
                  type="text"
                  value={primaryPhone}
                  onChange={(e) => setPrimaryPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div>
                <label className="text-slate-700 font-bold block mb-1">Alternate Mobile</label>
                <input
                  type="text"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div>
                <label className="text-slate-700 font-bold block mb-1">Residential Address</label>
                <input
                  type="text"
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <input
                  type="text"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-900 mt-1.5 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditContactModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-[#BC0118] hover:bg-red-800 disabled:opacity-50 text-white font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isSaving && (
                    <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  )}
                  <span>{isSaving ? 'Saving to Database...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document View Modal */}
      {showDocPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-2xs p-4">
          <div className="w-full max-w-[380px] bg-white rounded-3xl p-5 shadow-2xl border border-slate-100 space-y-3 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">{showDocPreviewModal}</h3>
              <button
                type="button"
                onClick={() => setShowDocPreviewModal(null)}
                className="p-1 text-slate-400 hover:text-black cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const docMap: Record<string, { status: string; number: string }> = {
                'Identity Proof (Aadhaar)': { status: docStatuses.aadhaar, number: aadhaarNumber },
                'Commercial Driving License': { status: docStatuses.dl, number: dlNumber },
                'Vehicle RC Certificate': { status: docStatuses.rc, number: vehicleReg },
                'Fleet Insurance Policy': { status: docStatuses.insurance, number: insuranceNumber },
              };
              const info = docMap[showDocPreviewModal] || { status: 'Not Uploaded', number: 'On File' };
              const isVerified = info.status === 'Verified';
              return (
                <div className="w-full h-56 bg-slate-100 rounded-xl flex items-center justify-center border border-slate-200 p-4 text-center">
                  <div>
                    <ShieldCheck className={`w-12 h-12 mx-auto mb-2 ${isVerified ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <p className="text-xs font-bold text-slate-800">{info.number}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{partnerCode} {driverName} • {hubName}</p>
                    <span className={`inline-block mt-3 px-3 py-1 rounded-full text-[10px] font-bold ${
                      isVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                    }`}>
                      {info.status}
                    </span>
                  </div>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() => setShowDocPreviewModal(null)}
              className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-black transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {showChangePasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleChangePasswordSubmit}
            className="w-full max-w-[360px] bg-white rounded-2xl p-5 shadow-2xl border border-slate-100 space-y-3.5"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-black text-slate-900">Change Portal Password</h3>
              <button
                type="button"
                onClick={() => setShowChangePasswordModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {passwordError && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-xs font-semibold text-rose-700">
                {passwordError}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 uppercase">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-red-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 uppercase">New Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-red-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 uppercase">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-red-500"
              />
            </div>
            <button
              type="submit"
              disabled={isChangingPassword}
              className="w-full py-2.5 rounded-xl bg-[#BC0118] hover:bg-red-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isChangingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
