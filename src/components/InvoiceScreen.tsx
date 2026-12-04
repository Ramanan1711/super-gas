'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Image from 'next/image';
import BrandLogo from '@/components/BrandLogo';
import {
  Phone,
  MapPin,
  ArrowLeft,
  Check,
  ArrowLeftRight,
  ArrowUp,
  ArrowDown,
  Info,
  Download,
  Lock,
  ArrowRight,
  RefreshCw,
  Printer,
  Share2,
} from 'lucide-react';
import type { Delivery } from './DeliveryScreen';
import {
  DEFAULT_DELIVERY_PRICING,
  getCategoryUnitPrice,
  getCustomerGstPercent,
  type DeliveryPricingConfig,
} from '@/lib/product-codes';

interface InvoiceScreenProps {
  selectedDelivery: Delivery;
  deliveries: Delivery[];
  selectedCategories: string[];
  categoryQuantities: Record<string, number>;
  emptyCollectedCounts: Record<string, number>;
  gstRequired: boolean;
  pricing?: DeliveryPricingConfig;
  onToggleGst: () => void;
  onBack: () => void;
  onContinueToPayment: () => void;
  isSubmitting: boolean;
  getInitials: (name: string) => string;
}

export default function InvoiceScreen({
  selectedDelivery,
  deliveries,
  selectedCategories,
  categoryQuantities,
  emptyCollectedCounts,
  gstRequired,
  pricing = DEFAULT_DELIVERY_PRICING,
  onToggleGst,
  onBack,
  onContinueToPayment,
  isSubmitting,
  getInitials,
}: InvoiceScreenProps) {
  const customerIndex = deliveries.findIndex((d) => d.id === selectedDelivery.id);
  const customerCode = selectedDelivery.customer.customerCode || `CUS-${String(customerIndex >= 0 ? customerIndex + 124 : 124).padStart(5, '0')}`;

  // Live real-time clock: continuously updates every second so the date & time stays live
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Use persisted invoice number for completed deliveries, otherwise generate dynamic preview number
  const invoiceNo = useMemo(() => {
    if (selectedDelivery.status === 'DELIVERED' && selectedDelivery.invoiceNumber) {
      return selectedDelivery.invoiceNumber;
    }
    const now = currentTime;
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const dateCode = `${year}${month}${day}`;
    const seq = String(customerIndex >= 0 ? customerIndex + 1 : 1).padStart(3, '0');
    return `INV-${dateCode}-${seq}`;
  }, [customerIndex, currentTime, selectedDelivery.status, selectedDelivery.invoiceNumber]);

  // Format live Date & Time: "DD MMM YYYY • hh:mm A"
  const formattedDateTime = useMemo(() => {
    const target =
      selectedDelivery.status === 'DELIVERED' && selectedDelivery.deliveredAt
        ? new Date(selectedDelivery.deliveredAt)
        : currentTime;
    const formattedDate = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(target);

    const formattedTime = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(target);

    return `${formattedDate} • ${formattedTime}`;
  }, [currentTime, selectedDelivery.status, selectedDelivery.deliveredAt]);

  // Dynamic Outgoing (Handed Over) Text from previous page
  const outgoingCategories = selectedCategories.length > 0
    ? selectedCategories.map((c) => `${categoryQuantities[c] ?? 1}x ${c}`).join(', ')
    : '1x 14.2 kg Domestic';
  const outgoingText = `${outgoingCategories} Cylinders Filled`;

  // Dynamic Incoming (Collected) Empty Cylinders & Total Count from previous page
  const collectedEmptyCategories = Object.entries(emptyCollectedCounts)
    .filter(([, count]) => (count ?? 0) > 0)
    .map(([cat, count]) => `${count}x ${cat}`);
  
  const totalReturned = Object.values(emptyCollectedCounts).reduce((acc, curr) => acc + curr, 0);

  const incomingText = collectedEmptyCategories.length > 0
    ? `${collectedEmptyCategories.join(', ')} Empty Cylinders`
    : '0 Empty Cylinders Returned';

  const isPersistedReceipt =
    selectedDelivery.status === 'DELIVERED' &&
    selectedDelivery.amount !== undefined &&
    selectedDelivery.amount !== null;

  const computedSubtotal = selectedCategories.length > 0
    ? selectedCategories.reduce((sum, cat) => {
        const qty = categoryQuantities[cat] ?? 1;
        const price = getCategoryUnitPrice(cat, pricing);
        return sum + qty * price;
      }, 0)
    : getCategoryUnitPrice(selectedDelivery.cylinderType || '14.2 kg Domestic', pricing);

  const gstPercent = getCustomerGstPercent(
    selectedDelivery.customer.customerType || selectedDelivery.customer.type,
    pricing
  );
  const computedGst = gstRequired ? Math.round(computedSubtotal * (gstPercent / 100) * 100) / 100 : 0;

  const totalPayable = isPersistedReceipt
    ? Number(selectedDelivery.amount)
    : computedSubtotal + computedGst;
  const gstAmount = isPersistedReceipt
    ? Number(selectedDelivery.invoiceTaxAmount ?? 0)
    : computedGst;
  const subtotal = isPersistedReceipt
    ? Math.max(0, totalPayable - gstAmount)
    : computedSubtotal;

  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleShare = async () => {
    const summary = `*Super Gas Delivery Invoice*\nInvoice: ${invoiceNo}\nCustomer: ${selectedDelivery.customer.name} (${customerCode})\nItems Handed Over: ${outgoingText}\nEmpties Collected: ${incomingText}\nTotal Amount: ₹${Math.round(totalPayable)}/-\nDate: ${formattedDateTime}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Invoice ${invoiceNo} - Super Gas`,
          text: summary,
        });
        return;
      } catch {
        // user dismiss or unsupported
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(summary);
        setShareFeedback('Invoice summary copied to clipboard!');
        setTimeout(() => setShareFeedback(null), 3000);
        return;
      } catch {
        // fallback
      }
    }
    setShareFeedback('Unable to access clipboard. Please use Print / Save PDF.');
    setTimeout(() => setShareFeedback(null), 3500);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-50">
      {shareFeedback && (
        <div className="bg-slate-900 text-white text-xs font-bold px-4 py-2 text-center shadow-sm">
          {shareFeedback}
        </div>
      )}
      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5">
        {/* Header Card */}
        <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-800 hover:bg-slate-200 active:scale-95 transition cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 leading-tight">Invoice</h1>
              <p className="text-xs text-slate-500 font-medium">Generated delivery receipt &amp; custody summary</p>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100/90 border border-slate-200/60 flex items-center justify-center p-1.5 shadow-2xs">
            <BrandLogo className="h-4 w-auto object-contain" />
          </div>
        </div>

        {/* Document Meta Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider">
              <Image
                src="/images/icons/receipt-red.png"
                alt="Document Meta"
                width={16}
                height={18}
                className="w-4 h-[18px] shrink-0 object-contain"
              />
              <span className="text-slate-400">DOCUMENT META</span>
            </div>
            {selectedDelivery.status === 'DELIVERED' && selectedDelivery.paymentStatus === 'PAID' ? (
              <div className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                <span>PAID</span>
              </div>
            ) : selectedDelivery.status === 'DELIVERED' && selectedDelivery.paymentStatus === 'PARTIALLY_PAID' ? (
              <div className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#D97706]"></span>
                <span>PARTIALLY PAID</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#D97706]"></span>
                <span>PENDING PAYMENT</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                INVOICE NO.
              </span>
              <span className="text-xs sm:text-[13px] font-extrabold text-slate-900 mt-0.5 block truncate">
                {invoiceNo}
              </span>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                DATE &amp; TIME
              </span>
              <span className="text-xs sm:text-[13px] font-extrabold text-slate-900 mt-0.5 block truncate">
                {formattedDateTime}
              </span>
            </div>
          </div>
        </div>

        {/* Customer Information Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              CUSTOMER INFORMATION
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-semibold border border-slate-200/60">
              {customerCode}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EEF2F6] text-slate-700 font-bold flex items-center justify-center text-sm shrink-0 shadow-2xs">
              {getInitials(selectedDelivery.customer.name)}
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 leading-tight">
                {selectedDelivery.customer.name}
              </h3>
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{selectedDelivery.customer.phone}</span>
              </div>
              <div className="flex items-start gap-1.5 text-xs text-slate-500">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <p className="leading-snug">
                  {selectedDelivery.customer.address || 'Address not provided'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Cylinder Transaction Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              CYLINDER TRANSACTION (PHYSICAL HANDOVER)
            </span>
            <ArrowLeftRight className="w-4 h-4 text-slate-400" />
          </div>

          {/* OUTGOING (HANDED OVER) */}
          <div className="bg-[#FFF5F5] border border-red-100 rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-md bg-[#E81B24] text-white flex items-center justify-center shrink-0">
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
              </div>
              <span className="text-xs font-bold text-[#E81B24] uppercase tracking-wide">
                OUTGOING (HANDED OVER)
              </span>
            </div>
            <div className="border-b border-red-100"></div>
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-bold text-slate-800">
                {outgoingText}
              </span>
              <div className="text-right shrink-0 ml-2">
                <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                  SUBTOTAL
                </span>
                <span className="text-sm sm:text-base font-extrabold text-slate-900">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* INCOMING (COLLECTED) */}
          <div className="bg-[#F0FDF4] border border-emerald-100 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-md bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                </div>
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wide">
                  INCOMING (COLLECTED)
                </span>
              </div>
              <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                <Check className="w-3 h-3 stroke-[3]" />
                <span>{totalReturned} Returned</span>
              </div>
            </div>
            <div className="pt-1">
              <p className="text-xs sm:text-sm font-bold text-slate-800">
                {incomingText}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 mt-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Physical cylinder return (No monetary deduction)</span>
              </div>
            </div>
          </div>
        </div>

        {/* GST Required Card */}
        <button
          type="button"
          role="switch"
          aria-checked={gstRequired}
          disabled={isPersistedReceipt}
          onClick={onToggleGst}
          className={`w-full text-left bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs flex items-center justify-between select-none group transition ${
            isPersistedReceipt ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:border-slate-300'
          }`}
        >
          <span className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
            GST REQUIRED
          </span>
          <div
            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center transition-colors ${
              gstRequired ? 'border-[#BC0118] bg-[#BC0118] text-white' : 'border-[#BC0118] bg-white group-hover:border-red-700'
            }`}
          >
            {gstRequired && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
          </div>
        </button>

        {/* Billing Summary */}
        <div className="space-y-2.5 px-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              BILLING SUMMARY
            </span>
            <span className="text-xs font-medium text-slate-500">
              Standard Agency Tariff
            </span>
          </div>
          <div className="space-y-1.5 text-xs sm:text-sm">
            <div className="flex items-center justify-between text-slate-600">
              <span>Subtotal ({outgoingCategories})</span>
              <span className="font-bold text-slate-900">
                ₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            {gstRequired && (
              <div className="flex items-center justify-between text-slate-600 animate-in fade-in duration-150">
                <div className="flex items-center gap-1.5">
                  <span>GST / Applicable Taxes ({gstPercent}%)</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200/60">
                    CGST+SGST
                  </span>
                </div>
                <span className="font-bold text-slate-900">
                  ₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-slate-600">
              <span>Delivery &amp; Handling Charges</span>
              <span className="font-bold text-emerald-600">FREE (₹0.00)</span>
            </div>
          </div>
        </div>

        {/* Total Amount Payable Card */}
        <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              TOTAL AMOUNT PAYABLE
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Inclusive of all duties
            </span>
          </div>
          <span className="text-2xl sm:text-3xl font-black text-[#E81B24] tracking-tight">
            ₹{Math.round(totalPayable).toLocaleString('en-IN')}/-
          </span>
        </div>

        {/* Actions: Print Receipt & Share Digital Receipt & Download */}
        <div className="flex items-center justify-center gap-2 pt-1 pb-1">
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          >
            <Printer className="w-4 h-4 text-slate-500 stroke-[2.2]" />
            <span>Print Receipt</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          >
            <Share2 className="w-4 h-4 text-slate-500 stroke-[2.2]" />
            <span>Share Receipt</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-[#E81B24] border border-red-200/60 text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          >
            <Download className="w-4 h-4 stroke-[2.2]" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Bottom Action Area */}
      <div className="shrink-0 p-4 pt-2 pb-6 bg-slate-50 border-t border-slate-200/60">
        {selectedDelivery.status === 'DELIVERED' ? (
          <>
            <button
              type="button"
              onClick={onBack}
              className="w-full py-3.5 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition active:scale-[0.99] shadow-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Done · Back to Deliveries</span>
            </button>
            <div className="flex items-center justify-center gap-1 text-[11px] text-emerald-700 font-semibold text-center mt-2.5">
              <Check className="w-3 h-3 stroke-[2.5]" />
              <span>Delivery completed &amp; receipt recorded</span>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onContinueToPayment}
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition active:scale-[0.99] shadow-md bg-[#E81B24] hover:bg-red-700 text-white cursor-pointer"
            >
              {isSubmitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Continue to Payment</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </>
              )}
            </button>
            <div className="flex items-center justify-center gap-1 text-[11px] text-slate-400 font-normal text-center mt-2.5">
              <Lock className="w-3 h-3" />
              <span>Invoice finalized • Payment collection in next step</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
