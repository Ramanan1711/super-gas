'use client';

import React, { useState } from 'react';
import { useLiveClock } from '@/hooks/useLiveClock';
import {
  ArrowLeft,
  Phone,
  MapPin,
  Truck,
  Building2,
  FileText,
  CreditCard,
  Download,
  Share2,
  CheckCircle2,
  Info,
  Tag,
  Wifi,
  Flame,
} from 'lucide-react';

export interface CustomerInvoiceDetailScreenProps {
  invoiceNo?: string;
  status?: 'Paid' | 'Unpaid' | 'Partial Payment';
  hasGst?: boolean;
  dateTime?: string;
  deliveryDate?: string;
  customerName?: string;
  customerCode?: string;
  customerCategory?: string;
  customerAddress?: string;
  customerPhone?: string;
  deliveryRef?: string;
  deliveryPartner?: string;
  totalAmount?: number;
  receivedAmount?: number;
  balanceDue?: number;
  subtotal?: number;
  taxAmount?: number;
  items?: Array<{
    label: string;
    filledDelivered: number;
    emptyCollected: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  payments?: Array<{
    id?: string;
    amount: number;
    paymentMethod: string;
    referenceNumber?: string;
    transactionDate: string;
    notes?: string;
  }>;
  onBack?: () => void;
  initialVariant?: 'with-gst-paid' | 'without-gst-unpaid' | 'without-gst-partial';
}

export default function CustomerInvoiceDetailScreen({
  invoiceNo = 'INV-20261018-052',
  status: propStatus,
  hasGst: propHasGst,
  dateTime = '18 Oct 2026, 03:45 PM',
  deliveryDate = '18 Oct 2026',
  customerName = 'Customer',
  customerCode = 'CUS-N/A',
  customerCategory = 'Commercial',
  customerAddress = 'Address not available',
  customerPhone = 'Not provided',
  deliveryRef = 'DEL-N/A',
  deliveryPartner = 'Assigned Delivery Partner',
  totalAmount = 0,
  receivedAmount: propReceivedAmount,
  balanceDue: propBalanceDue,
  subtotal: propSubtotal,
  taxAmount: propTaxAmount,
  items = [],
  payments = [],
  onBack,
  initialVariant = 'with-gst-paid',
}: CustomerInvoiceDetailScreenProps) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const status: 'Paid' | 'Unpaid' | 'Partial Payment' =
    propStatus ??
    (initialVariant === 'without-gst-unpaid'
      ? 'Unpaid'
      : initialVariant === 'without-gst-partial'
      ? 'Partial Payment'
      : 'Paid');

  const liveClock = useLiveClock();

  const isWithGst: boolean =
    propHasGst !== undefined
      ? propHasGst
      : initialVariant === 'with-gst-paid';

  const receivedAmount =
    propReceivedAmount !== undefined
      ? propReceivedAmount
      : status === 'Unpaid'
      ? 0
      : status === 'Partial Payment'
      ? 5000
      : totalAmount;

  const balanceDue =
    propBalanceDue !== undefined
      ? propBalanceDue
      : status === 'Paid'
      ? 0
      : status === 'Unpaid'
      ? totalAmount
      : totalAmount - receivedAmount;

  return (
    <div className="w-full h-full bg-[#F8FAFC] flex flex-col font-sans antialiased text-slate-800 overflow-hidden relative">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="absolute top-12 left-4 right-4 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Device Status Bar */}
      <div className="shrink-0 px-6 pt-3 pb-1 flex items-center justify-between text-xs font-bold text-slate-800 bg-white select-none">
        <span>{liveClock}</span>
        {/* Camera Punch-Hole Notch */}
        <div className="w-4 h-4 rounded-full bg-black -ml-4" />
        {/* System Status Icons */}
        <div className="flex items-center gap-1.5 text-slate-800">
          <Wifi className="w-3.5 h-3.5 stroke-[2.4]" />
          <div className="flex items-end gap-0.5 h-3">
            <span className="w-0.5 h-1.5 bg-slate-800 rounded-2xs" />
            <span className="w-0.5 h-2 bg-slate-800 rounded-2xs" />
            <span className="w-0.5 h-2.5 bg-slate-800 rounded-2xs" />
            <span className="w-0.5 h-3 bg-slate-800 rounded-2xs" />
          </div>
          <div className="w-5 h-2.5 border-1.5 border-slate-800 rounded-2xs p-0.5 flex items-center">
            <div className="h-full w-full bg-slate-800 rounded-3xs" />
          </div>
        </div>
      </div>

      {/* Screen Header Bar */}
      <div className="shrink-0 px-4 py-3 flex items-center gap-3 bg-white border-b border-slate-100">
        <button
          type="button"
          onClick={onBack ? onBack : () => window.history.back()}
          className="p-1 -ml-1 text-slate-900 hover:text-slate-600 transition cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
        </button>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">
          Invoice
        </h1>
      </div>

      {/* Scrollable Screen Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5 pb-24">
        {/* 1. Tax Invoice Header Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
          <span className="block text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">
            TAX INVOICE
          </span>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-slate-900 tracking-tight">
              {invoiceNo}
            </h2>
            {status === 'Paid' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F8EE] text-[#16A34A]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                Paid
              </span>
            )}
            {status === 'Unpaid' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FEECEC] text-[#DC2626]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
                Unpaid
              </span>
            )}
            {status === 'Partial Payment' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3E7] text-[#D97706]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                Partial Payment
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                Invoice Date &amp; Time
              </span>
              <p className="text-xs font-bold text-slate-800 mt-0.5">
                {dateTime}
              </p>
            </div>
            <div>
              <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                Delivery Date
              </span>
              <p className="text-xs font-bold text-slate-800 mt-0.5">
                {deliveryDate}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 text-xs text-slate-600 font-semibold">
            <Tag className="w-3.5 h-3.5 text-slate-400" />
            <span>Customer Ref:</span>
            <span className="font-extrabold text-slate-900">{customerCode}</span>
          </div>
        </div>

        {/* 2. Customer Details Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#BC0118]" />
              <h3 className="text-sm font-black text-slate-900">Customer Details</h3>
            </div>
            <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-md">
              {customerCategory}
            </span>
          </div>

          <div>
            <h4 className="text-base font-black text-slate-900">{customerName}</h4>
            <p className="text-xs text-slate-400 font-medium mt-0.5">
              EA {customerCode} · Food &amp; Hospitality
            </p>
          </div>

          {/* Address Box */}
          <div className="bg-[#F8FAFC] rounded-xl p-3 flex items-start gap-2.5 border border-slate-100/80">
            <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-700 font-medium leading-relaxed">
              {customerAddress}
            </p>
          </div>

          {/* Contact Row */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Phone className="w-3.5 h-3.5 text-slate-500" />
              <span>{customerPhone}</span>
            </div>
            <a
              href={`tel:${customerPhone.replace(/[^+0-9]/g, '')}`}
              onClick={() => triggerToast(`Dialing ${customerPhone}...`)}
              className="bg-white border border-slate-200/90 hover:bg-slate-50 text-slate-800 font-bold text-xs px-3 py-1.5 rounded-xl shadow-2xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5 text-slate-600" />
              <span>Call Customer</span>
            </a>
          </div>
        </div>

        {/* 3. Delivery Details Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#BC0118]" />
              <h3 className="text-sm font-black text-slate-900">Delivery Details</h3>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#E8F8EE] text-[#16A34A]">
              <CheckCircle2 className="w-3 h-3" />
              Completed
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Delivery Reference</span>
              <span className="font-bold text-slate-900 font-mono">{deliveryRef}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Delivery Partner</span>
              <span className="font-bold text-slate-900">{deliveryPartner}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Timestamp</span>
              <span className="font-bold text-slate-900">{dateTime}</span>
            </div>
          </div>
        </div>

        {/* 4. Cylinder Details Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#BC0118]" />
              <h3 className="text-sm font-black text-slate-900">Cylinder Details</h3>
            </div>
            <span className="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded-md">
              Master Catalog Sync
            </span>
          </div>

          {/* Line Items */}
          {items.length === 0 ? (
            <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 text-xs text-slate-500 text-center font-medium">
              No cylinder line items recorded for this invoice.
            </div>
          ) : (
            items.map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                className={`space-y-1.5 pt-1 ${idx < items.length - 1 ? 'border-b border-slate-100 pb-3' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-slate-900">{item.label}</span>
                    <span className="bg-slate-100 text-slate-600 text-[9px] font-bold px-1.5 py-0.5 rounded">
                      Standard
                    </span>
                  </div>
                  <span className="text-xs font-black text-slate-900">
                    ₹{Number(item.totalPrice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-medium">
                  Rate: ₹{Number(item.unitPrice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} / cyl
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <span className="bg-[#E8F8EE] text-[#16A34A] text-[10px] font-bold px-2 py-0.5 rounded">
                    Filled Delivered: {item.filledDelivered} cyl
                  </span>
                  <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded">
                    Empty Collected: {item.emptyCollected} cyl
                  </span>
                </div>
              </div>
            ))
          )}

          {/* Info Note */}
          <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2.5 flex items-start gap-1.5 text-[10px] text-slate-500 font-medium leading-relaxed">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Filled delivered and empty collected represent confirmed physical handover. Customer cylinder holdings are not calculated or altered.
            </span>
          </div>
        </div>

        {/* 5. Invoice Summary Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#BC0118]" />
            <h3 className="text-sm font-black text-slate-900">Invoice Summary</h3>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-medium">
                Cylinder Amount ({items.reduce((s, i) => s + Number(i.filledDelivered || 0), 0)} Cylinders)
              </span>
              <span className="font-extrabold text-slate-900">
                ₹{Number(propSubtotal ?? totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-medium">Delivery / Freight Charges</span>
              <span className="font-extrabold text-slate-900">
                ₹0.00 <span className="text-emerald-600 font-bold">(Exempt)</span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-medium">Applicable Discounts</span>
              <span className="font-extrabold text-slate-900">- ₹0.00</span>
            </div>

            {/* Taxes / GST row: Only displayed when in "with GST" mode */}
            {isWithGst && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-medium">Taxes / GST</span>
                <span className="font-extrabold text-slate-900">
                  ₹{Number(propTaxAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>

          {/* Total Breakdown Inner Box */}
          <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100/90 space-y-2 mt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-900">Total Invoice Amount</span>
              <span className="text-base font-black text-slate-900">
                ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Total Received</span>
              <span className="font-black text-emerald-600">
                ₹{receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/60">
              <span className="text-slate-500 font-medium">Balance Due</span>
              <div className="flex items-center gap-1.5">
                {status === 'Paid' ? (
                  <>
                    <span className="bg-[#E8F8EE] text-[#16A34A] text-[9px] font-bold px-1.5 py-0.5 rounded">
                      Zero Balance
                    </span>
                    <span className="font-black text-slate-900">₹0.00</span>
                  </>
                ) : status === 'Unpaid' ? (
                  <span className="font-black text-rose-600">
                    ₹{balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                ) : (
                  <span className="font-black text-amber-600">
                    ₹{balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 6. Payment History Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#BC0118]" />
              <h3 className="text-sm font-black text-slate-900">Payment History</h3>
            </div>
            <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-full">
              {payments.length} {payments.length === 1 ? 'Record' : 'Records'}
            </span>
          </div>

          {payments.length === 0 ? (
            <div className="p-3 bg-[#F8FAFC] rounded-xl border border-slate-100/90 text-xs text-slate-500 text-center font-medium">
              No payments recorded yet for this invoice.
            </div>
          ) : (
            payments.map((pay, idx) => (
              <div key={pay.id || idx} className="p-3 bg-[#F8FAFC] rounded-xl border border-slate-100/90 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900">
                    ₹{Number(pay.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                  <span className="bg-[#E8F8EE] text-[#16A34A] text-[9px] font-bold px-1.5 py-0.5 rounded">
                    ✓ Received
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 font-medium">
                  {pay.paymentMethod === 'UPI_QR'
                    ? 'Instant UPI / BharatQR'
                    : pay.paymentMethod === 'BANK_TRANSFER'
                      ? 'Bank Transfer'
                      : 'Cash Handover'}
                </p>
                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                  <span>Ref: {pay.referenceNumber || invoiceNo}</span>
                  <span>
                    {new Date(pay.transactionDate).toLocaleString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </span>
                </div>
              </div>
            ))
          )}

          {/* Info Note */}
          <div className="bg-[#F8FAFC] border border-slate-100 rounded-xl p-2.5 flex items-start gap-1.5 text-[10px] text-slate-500 font-medium leading-relaxed">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Payments recorded in real-time. End-of-day driver cash settlement with depot admin does not alter customer invoice balances.
            </span>
          </div>
        </div>

        {/* 7. Settlement Summary Card */}
        <div
          className={`rounded-2xl p-4 border shadow-2xs space-y-2 ${
            status === 'Paid'
              ? 'bg-[#E8F8EE] border-emerald-100'
              : status === 'Partial Payment'
                ? 'bg-amber-50 border-amber-100'
                : 'bg-rose-50 border-rose-100'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-black text-slate-500 uppercase tracking-wider">
              SETTLEMENT SUMMARY
            </span>
            <span
              className={`text-white text-[9px] font-bold px-2 py-0.5 rounded-full ${
                status === 'Paid'
                  ? 'bg-emerald-600'
                  : status === 'Partial Payment'
                    ? 'bg-amber-600'
                    : 'bg-rose-600'
              }`}
            >
              {status === 'Paid'
                ? 'Fully Settled'
                : status === 'Partial Payment'
                  ? 'Partially Settled'
                  : 'Payment Pending'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <span className="block text-[10px] text-slate-500 font-medium">Total Settled</span>
              <span className="text-base font-black text-slate-900">
                ₹{receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="text-right">
              <span className="block text-[10px] text-slate-500 font-medium">Remaining Balance</span>
              <span
                className={`text-base font-black ${
                  balanceDue === 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                ₹{balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Buttons */}
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-white/95 backdrop-blur-md border-t border-slate-100 flex items-center gap-3 z-30 print:hidden">
        <button
          type="button"
          onClick={() => {
            if (typeof window !== 'undefined') {
              window.print();
            }
            triggerToast(`Opened print/PDF view for ${invoiceNo}`);
          }}
          className="flex-1 bg-slate-100 hover:bg-slate-200 active:scale-98 text-slate-700 font-bold text-xs py-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
        >
          <Download className="w-4 h-4 text-slate-600" />
          <span>Download PDF</span>
        </button>

        <button
          type="button"
          onClick={async () => {
            const shareText = `Super Gas Invoice ${invoiceNo}\nCustomer: ${customerName} (${customerCode})\nTotal: ₹${totalAmount.toFixed(2)}\nStatus: ${status}\nBalance Due: ₹${balanceDue.toFixed(2)}`;
            if (typeof navigator !== 'undefined' && navigator.share) {
              try {
                await navigator.share({ title: `Invoice ${invoiceNo}`, text: shareText });
                return;
              } catch {
                // fallback to clipboard
              }
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard) {
              await navigator.clipboard.writeText(shareText).catch(() => undefined);
            }
            triggerToast(`Invoice summary for ${invoiceNo} copied to clipboard`);
          }}
          className="flex-1 bg-slate-100 hover:bg-slate-200 active:scale-98 text-slate-700 font-bold text-xs py-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
        >
          <Share2 className="w-4 h-4 text-slate-600" />
          <span>Share Invoice</span>
        </button>
      </div>
    </div>
  );
}
