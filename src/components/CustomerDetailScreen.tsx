'use client';

import React, { useEffect, useMemo, useState } from 'react';
import CustomerAllDeliveriesScreen from './CustomerAllDeliveriesScreen';
import {
  ArrowLeft,
  Phone,
  MapPin,
  Copy,
  Check,
  BookOpen,
  Info,
  Truck,
  RotateCcw,
  ChevronRight,
} from 'lucide-react';
import type { Delivery } from './DeliveryScreen';

interface CustomerDetailScreenProps {
  customer?: {
    id?: string;
    code?: string;
    name?: string;
    phone?: string;
    address?: string;
    type?: string;
    customerType?: string;
    currentBalance?: number;
    cylinderType?: string;
    matchedDelivery?: Delivery;
  };
  onBack: () => void;
  onStartDelivery: (delivery: Delivery) => void;
}

export default function CustomerDetailScreen({
  customer,
  onBack,
  onStartDelivery,
}: CustomerDetailScreenProps) {
  const [copied, setCopied] = useState(false);
  const [showAllDeliveries, setShowAllDeliveries] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<
    Array<{
      id: string;
      invoiceNumber: string;
      timestamp: string;
      deliveredAtIso?: string;
      amount: number;
      paidAmount: number;
      dueAmount: number;
      paymentStatus: string;
      items?: Array<{
        label: string;
        filledDelivered: number;
        emptyCollected: number;
      }>;
    }>
  >([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const customerName = customer?.name || customer?.matchedDelivery?.customer?.name || 'Customer';
  const customerCode = customer?.code || customer?.matchedDelivery?.customer?.customerCode || 'CUS-N/A';
  const customerType = customer?.type || customer?.matchedDelivery?.customer?.type || 'Commercial';
  const customerPhone = customer?.phone || customer?.matchedDelivery?.customer?.phone || 'Not provided';
  const customerAddress =
    customer?.address || customer?.matchedDelivery?.customer?.address || 'Address not available';

  const [customerOutstandingBalance, setCustomerOutstandingBalance] = useState<number>(0);

  useEffect(() => {
    const targetId = customer?.id || customer?.matchedDelivery?.customerId;
    if (!targetId) return;
    let ignore = false;
    async function loadHistory() {
      setIsLoadingHistory(true);
      try {
        const res = await fetch(`/api/deliveries/history?customerId=${encodeURIComponent(targetId!)}`);
        if (!res.ok) return;
        const json = await res.json();
        if (!ignore && json?.success && Array.isArray(json?.data?.records)) {
          setHistoryRecords(json.data.records);
          if (json?.data?.customerOutstandingBalance !== undefined) {
            setCustomerOutstandingBalance(Number(json.data.customerOutstandingBalance || 0));
          }
        }
      } catch {
        // ignore network error
      } finally {
        if (!ignore) setIsLoadingHistory(false);
      }
    }
    loadHistory();
    return () => {
      ignore = true;
    };
  }, [customer?.id, customer?.matchedDelivery?.customerId]);

  const matchedAmount = customer?.matchedDelivery?.amount ?? 0;
  const isMatchedPaid = customer?.matchedDelivery?.paymentStatus === 'PAID';
  const historyDueSum =
    historyRecords.length > 0
      ? historyRecords.reduce((sum, r) => sum + Number(r.dueAmount || 0), 0)
      : customer?.matchedDelivery && !isMatchedPaid
        ? matchedAmount
        : 0;
  const outstandingAmount = Math.max(customerOutstandingBalance, historyDueSum);
  const paidAmount =
    historyRecords.length > 0
      ? historyRecords.reduce((sum, r) => sum + Number(r.paidAmount || 0), 0)
      : customer?.matchedDelivery && isMatchedPaid
        ? matchedAmount
        : 0;
  const unpaidCount =
    historyRecords.length > 0
      ? historyRecords.filter((r) => r.paymentStatus === 'Unpaid').length
      : outstandingAmount > 0
        ? 1
        : 0;
  const partialCount =
    historyRecords.length > 0
      ? historyRecords.filter((r) => r.paymentStatus === 'Partially Paid').length
      : 0;

  const cylinderSummaries = useMemo(() => {
    const map = new Map<string, { label: string; delivered: number; returned: number }>();
    for (const rec of historyRecords) {
      for (const item of rec.items || []) {
        const current = map.get(item.label) || { label: item.label, delivered: 0, returned: 0 };
        current.delivered += Number(item.filledDelivered || 0);
        current.returned += Number(item.emptyCollected || 0);
        map.set(item.label, current);
      }
    }
    return Array.from(map.values());
  }, [historyRecords]);

  const recentDispatches = useMemo(() => historyRecords.slice(0, 2), [historyRecords]);

  const handleCopyPhone = () => {
    navigator.clipboard?.writeText(customerPhone);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDelivery = () => {
    if (customer?.matchedDelivery) {
      onStartDelivery(customer.matchedDelivery);
    } else {
      const fallbackDelivery: Delivery = {
        id: customer?.id || 'cus-00042',
        customerId: customer?.id || 'cus-00042',
        customer: {
          id: customer?.id || 'cus-00042',
          name: customerName,
          phone: customerPhone,
          address: customerAddress,
          type: customerType,
          customerCode: customer?.code,
          customerType: customer?.customerType || customerType,
          currentBalance: Math.max(Number(customer?.currentBalance || 0), outstandingAmount),
        },
        status: 'PENDING',
        cylinderType:
          customer?.cylinderType ||
          (customerType.toUpperCase() === 'COMMERCIAL' ? '19 kg Commercial' : '14.2 kg Domestic'),
        quantity: 1,
        emptyCollected: 0,
        amount: 0,
        paymentMethod: 'CASH',
        paymentStatus: 'PENDING',
        notes: null,
        deliveredAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      onStartDelivery(fallbackDelivery);
    }
  };

  if (showAllDeliveries) {
    return (
      <div className="absolute inset-0 z-40 bg-white flex flex-col overflow-hidden animate-in fade-in slide-in-from-right duration-200">
        <CustomerAllDeliveriesScreen
          customerId={customer?.id || customer?.matchedDelivery?.customerId}
          customerName={customerName}
          customerCode={customerCode}
          customerAddress={customerAddress}
          customerPhone={customerPhone}
          customerCategory={customerType}
          onBack={() => setShowAllDeliveries(false)}
        />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-30 bg-[#F8FAFC] flex flex-col overflow-hidden">
      {/* Top Header */}
      <div className="shrink-0 bg-white/95 backdrop-blur-xs px-5 py-3.5 border-b border-slate-100 flex items-center gap-3.5 z-20">
        <button
          type="button"
          onClick={onBack}
          className="p-1 -ml-1 text-slate-700 hover:text-slate-900 active:scale-95 cursor-pointer transition"
          aria-label="Back to customers"
        >
          <ArrowLeft className="w-5 h-5 stroke-[2.4]" />
        </button>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">
          Customer Details
        </h1>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4 pb-28">
        {/* 1. Customer Info Card */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3.5">
          {/* Title & Badges */}
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-[22px] font-black text-slate-900 tracking-tight leading-tight">
              {customerName}
            </h2>

            {/* Badges Row: Code & Category */}
            <div className="flex items-center gap-2 pt-0.5">
              <span className="bg-[#EEF2F6] text-[#475569] text-xs font-semibold px-2.5 py-0.5 rounded-md">
                {customerCode}
              </span>
              <span className="bg-[#EEF2F6] text-[#475569] text-xs font-semibold px-2.5 py-0.5 rounded-md">
                {customerType}
              </span>
            </div>

            {/* Active Status Badge */}
            <div className="pt-0.5">
              <span className="inline-flex items-center gap-1.5 bg-[#DCFCE7] text-[#16A34A] text-[11px] font-bold px-2 py-0.5 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]"></span>
                <span>Active</span>
              </span>
            </div>
          </div>

          {/* Contact: Phone with Copy Action */}
          <div className="bg-[#F8FAFC] rounded-xl px-3.5 py-2.5 flex items-center justify-between border border-slate-100">
            <div className="flex items-center gap-2.5 text-slate-800">
              <Phone className="w-4 h-4 text-slate-700 stroke-[2] shrink-0" />
              <span className="text-xs sm:text-sm font-semibold tracking-wide">
                {customerPhone}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyPhone}
              className="text-slate-400 hover:text-slate-600 active:scale-90 transition p-1 cursor-pointer"
              title="Copy phone"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Delivery Address */}
          <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-1">
            <div className="flex items-center gap-1.5 text-[#E81B24]">
              <MapPin className="w-4 h-4 text-[#E81B24] stroke-[2.2] shrink-0" />
              <span className="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
                DELIVERY ADDRESS
              </span>
            </div>
            <p className="text-xs sm:text-[13px] font-medium text-slate-700 pl-5.5 leading-relaxed">
              {customerAddress}
            </p>
          </div>

          {/* Call Customer Button */}
          <a
            href={`tel:${customerPhone.replace(/\s+/g, '')}`}
            className="w-full bg-[#F1F5F9] hover:bg-slate-200 active:scale-98 border border-slate-200/90 rounded-xl py-2.5 text-xs sm:text-[13px] font-bold text-slate-800 flex items-center justify-center gap-2 cursor-pointer transition shadow-2xs"
          >
            <Phone className="w-4 h-4 text-[#E81B24] stroke-[2.2]" />
            <span>Call Customer</span>
          </a>
        </div>

        {/* 2. Account Summary Card */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3.5">
          {/* Header Row */}
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-[17px] font-extrabold text-slate-900 tracking-tight">
              Account Summary
            </h3>
            <div className="flex items-center gap-1.5 bg-[#EEF2F6] text-[#475569] text-[11px] font-semibold px-2.5 py-1 rounded-md">
              <BookOpen className="w-3.5 h-3.5 text-slate-500 stroke-[2]" />
              <span>Ledger Realtime</span>
            </div>
          </div>

          {/* Outstanding Balance Row */}
          <div className="bg-[#F8FAFC] rounded-xl p-3.5 flex items-center justify-between border border-slate-100">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">
                Outstanding Balance
              </span>
              <span className="text-[11px] text-slate-400 font-medium block mt-0.5">
                {unpaidCount > 0 ? `Due across ${unpaidCount} invoice` : 'No pending dues'}
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[#DC2626] tracking-tight">
              ₹{outstandingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>

          {/* Total Paid Amount Row */}
          <div className="bg-[#F8FAFC] rounded-xl p-3.5 flex items-center justify-between border border-slate-100">
            <span className="text-xs font-semibold text-slate-500">
              Total Paid Amount
            </span>
            <span className="text-sm sm:text-base font-extrabold text-slate-900">
              ₹{paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          {/* 2 Columns: Unpaid Invoices & Partially Paid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
              <span className="text-[11px] font-medium text-slate-500 block">
                Unpaid Invoices
              </span>
              <span className="text-sm font-black text-[#DC2626] block mt-0.5">
                {unpaidCount} {unpaidCount === 1 ? 'Invoice' : 'Invoices'}
              </span>
            </div>
            <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
              <span className="text-[11px] font-medium text-slate-500 block">
                Partially Paid
              </span>
              <span className="text-sm font-black text-slate-900 block mt-0.5">
                {partialCount} {partialCount === 1 ? 'Invoice' : 'Invoices'}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Cylinder Purchase & Return History Card */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-4">
          {/* Header */}
          <div>
            <h3 className="text-base sm:text-[17px] font-extrabold text-slate-900 tracking-tight">
              Cylinder Purchase & Return History
            </h3>
            <p className="text-[11px] text-slate-400 font-medium mt-0.5">
              Dynamic Admin Master Categories (Catalog Sync)
            </p>
          </div>

          {/* Categories List */}
          <div className="space-y-3">
            {isLoadingHistory ? (
              <div className="bg-[#F8FAFC] rounded-xl p-4 border border-slate-100 text-xs text-slate-500 text-center font-medium">
                Loading cylinder history...
              </div>
            ) : cylinderSummaries.length === 0 ? (
              <div className="bg-[#F8FAFC] rounded-xl p-4 border border-slate-100 text-xs text-slate-500 text-center font-medium">
                No cylinder deliveries recorded yet for this customer.
              </div>
            ) : (
              cylinderSummaries.map((cat) => (
                <div key={cat.label} className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {cat.label}
                    </span>
                    <span className="bg-[#EEF2F6] text-[#475569] text-[10px] font-bold px-2 py-0.5 rounded">
                      Catalog Sync
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase block">
                        TOTAL DELIVERED
                      </span>
                      <div className="flex items-baseline mt-0.5">
                        <span className="text-lg font-black text-slate-900">{cat.delivered}</span>
                        <span className="text-xs font-medium text-slate-500 ml-1">cyl</span>
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-wider uppercase block">
                        EMPTY RETURNED
                      </span>
                      <div className="flex items-baseline mt-0.5">
                        <span className="text-lg font-black text-[#16A34A]">{cat.returned}</span>
                        <span className="text-xs font-medium text-slate-500 ml-1">cyl</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Historical Note */}
          <div className="flex items-start gap-2 pt-1">
            <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-500 leading-snug">
              Historical transaction totals only. Does not represent current physical stock holding.
            </p>
          </div>

          {/* 2 History Action Buttons */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowAllDeliveries(true)}
              className="bg-[#F8FAFC] hover:bg-slate-100 active:scale-98 border border-slate-200/80 rounded-xl py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-bold text-slate-800 transition cursor-pointer shadow-2xs"
            >
              <Truck className="w-4 h-4 text-[#E81B24]" />
              <span>Delivery History</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAllDeliveries(true)}
              className="bg-[#F8FAFC] hover:bg-slate-100 active:scale-98 border border-slate-200/80 rounded-xl py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-bold text-slate-800 transition cursor-pointer shadow-2xs"
            >
              <RotateCcw className="w-4 h-4 text-[#16A34A]" />
              <span>Return History</span>
            </button>
          </div>
        </div>

        {/* 4. Recent Delivery History Card */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3.5">
          {/* Header Row */}
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-[17px] font-extrabold text-slate-900 tracking-tight">
              Recent Delivery History
            </h3>
            <span className="bg-[#EEF2F6] text-[#475569] text-[10px] font-bold px-2 py-0.5 rounded">
              Last {Math.min(2, recentDispatches.length)} Dispatches
            </span>
          </div>

          {recentDispatches.length === 0 ? (
            <div className="bg-[#F8FAFC] rounded-xl p-4 border border-slate-100 text-xs text-slate-500 text-center font-medium">
              No recent dispatches found for this customer.
            </div>
          ) : (
            recentDispatches.map((rec) => {
              const dtLabel = rec.deliveredAtIso
                ? new Date(rec.deliveredAtIso).toLocaleString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  })
                : rec.timestamp;
              const badgeCls =
                rec.paymentStatus === 'Paid'
                  ? 'bg-[#DCFCE7] text-[#16A34A]'
                  : rec.paymentStatus === 'Partially Paid'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-[#FEE2E2] text-[#DC2626]';
              return (
                <div key={rec.id} className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      #{rec.invoiceNumber}
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {dtLabel}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-slate-600 font-medium">
                    {(rec.items || []).map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between">
                        <span>{item.label}:</span>
                        <span className="text-slate-700">
                          {item.filledDelivered}x Delivered · {item.emptyCollected}x Collected
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                    <span className="text-xs font-extrabold text-slate-900">
                      Total: ₹{Number(rec.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className={`${badgeCls} font-bold text-[10px] px-2 py-0.5 rounded`}>
                      {rec.paymentStatus}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          {/* View All Deliveries Link */}
          <button
            type="button"
            onClick={() => setShowAllDeliveries(true)}
            className="w-full pt-1 flex items-center justify-between text-xs font-bold text-slate-900 hover:text-[#E81B24] transition cursor-pointer"
          >
            <span>View All Deliveries ({historyRecords.length})</span>
            <ChevronRight className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>
      </div>

      {/* Sticky Bottom Delivery Action Button */}
      <div className="absolute bottom-4 left-4 right-4 z-30">
        <button
          type="button"
          onClick={handleDelivery}
          className="w-full bg-[#E81B24] hover:bg-red-700 active:scale-98 text-white font-bold text-sm sm:text-base py-3.5 px-6 rounded-2xl shadow-lg shadow-red-600/30 flex items-center justify-center gap-2.5 transition cursor-pointer"
        >
          <Truck className="w-5 h-5 stroke-[2.2]" />
          <span>Delivery</span>
        </button>
      </div>
    </div>
  );
}
