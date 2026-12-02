'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useLiveClock } from '@/hooks/useLiveClock';
import { ArrowLeft, Search, Wifi } from 'lucide-react';
import CustomerInvoiceDetailScreen from './CustomerInvoiceDetailScreen';

export interface DeliveryHistoryItem {
  id: string;
  invoiceNo: string;
  dateTime: string;
  deliveryDate: string;
  timestamp: number;
  specs: {
    cylinderType: string;
    details: string;
  }[];
  totalAmount: number;
  receivedAmount: number;
  balanceDue: number;
  subtotal: number;
  taxAmount: number;
  totalDisplay: string;
  status: 'Paid' | 'Unpaid' | 'Partial Payment';
  hasGst?: boolean;
  deliveryPartner?: string;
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
}

interface CustomerAllDeliveriesScreenProps {
  onBack?: () => void;
  customerId?: string;
  customerName?: string;
  customerCode?: string;
  customerAddress?: string;
  customerPhone?: string;
  customerCategory?: string;
}

export default function CustomerAllDeliveriesScreen({
  onBack,
  customerId,
  customerName,
  customerCode,
  customerAddress,
  customerPhone,
  customerCategory,
}: CustomerAllDeliveriesScreenProps) {
  const liveClock = useLiveClock();
  const [deliveries, setDeliveries] = useState<DeliveryHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');
  const [selectedInvoice, setSelectedInvoice] = useState<DeliveryHistoryItem | null>(null);

  useEffect(() => {
    let ignore = false;
    async function loadDeliveries() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const query = customerId ? `?customerId=${encodeURIComponent(customerId)}` : '';
        const res = await fetch(`/api/deliveries/history${query}`);
        if (!res.ok) {
          if (!ignore) setLoadError('Could not load deliveries.');
          return;
        }
        const json = await res.json();
        const rawList = Array.isArray(json?.data?.records) ? json.data.records : [];
        const normalizedTarget = customerName?.trim().toLowerCase();

        const mapped: DeliveryHistoryItem[] = rawList
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .filter((d: any) => {
            if (customerId || !normalizedTarget) return true;
            return (d.customerName || '').toLowerCase().includes(normalizedTarget);
          })
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((d: any) => {
            const dt = new Date(d.deliveredAtIso || Date.now());
            const totalAmount = Number(d.amount || 0);
            const receivedAmount = Number(d.paidAmount || 0);
            const balanceDue = Number(d.dueAmount || 0);
            const subtotal = Number(d.subtotal || totalAmount);
            const taxAmount = Number(d.taxAmount || 0);
            let status: DeliveryHistoryItem['status'] = 'Unpaid';
            if (d.paymentStatus === 'Paid') status = 'Paid';
            else if (d.paymentStatus === 'Partially Paid') status = 'Partial Payment';

            const itemSpecs =
              Array.isArray(d.items) && d.items.length > 0
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                ? d.items.map((item: any) => ({
                    cylinderType: item.label || 'LPG Cylinder',
                    details: `${item.filledDelivered || 0}x Delivered · ${item.emptyCollected || 0}x Collected`,
                  }))
                : [
                    {
                      cylinderType: d.filledBreakdown || 'LPG Cylinder',
                      details: `${d.filledDeliveredCount || 0}x Delivered · ${d.emptyCollectedText || '0 Collected'}`,
                    },
                  ];

            return {
              id: d.id,
              invoiceNo: `#${d.invoiceNumber || `INV-${String(d.id).slice(-6).toUpperCase()}`}`,
              dateTime: dt.toLocaleString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
              }),
              deliveryDate: dt.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }),
              timestamp: dt.getTime(),
              specs: itemSpecs,
              totalAmount,
              receivedAmount,
              balanceDue,
              subtotal,
              taxAmount,
              totalDisplay: `₹${totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              status,
              hasGst: taxAmount > 0,
              deliveryPartner:
                d.partnerName && d.partnerCode
                  ? `${d.partnerName} (${d.partnerCode})`
                  : d.partnerName || undefined,
              items: Array.isArray(d.items) ? d.items : [],
              payments: Array.isArray(d.payments) ? d.payments : [],
            };
          });

        if (!ignore) {
          setDeliveries(mapped);
        }
      } catch {
        if (!ignore) setLoadError('Could not load deliveries.');
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    loadDeliveries();
    return () => {
      ignore = true;
    };
  }, [customerId, customerName]);

  const filteredAndSorted = useMemo(() => {
    let list = deliveries.filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.invoiceNo.toLowerCase().includes(q) ||
        item.dateTime.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'newest') {
      list = [...list].sort((a, b) => b.timestamp - a.timestamp);
    } else if (sortBy === 'oldest') {
      list = [...list].sort((a, b) => a.timestamp - b.timestamp);
    } else if (sortBy === 'highest') {
      list = [...list].sort((a, b) => b.totalAmount - a.totalAmount);
    } else if (sortBy === 'lowest') {
      list = [...list].sort((a, b) => a.totalAmount - b.totalAmount);
    }

    return list;
  }, [deliveries, searchQuery, sortBy]);

  if (selectedInvoice) {
    return (
      <div className="absolute inset-0 z-50 bg-white flex flex-col overflow-hidden animate-in fade-in slide-in-from-right duration-200">
        <CustomerInvoiceDetailScreen
          status={selectedInvoice.status}
          hasGst={selectedInvoice.hasGst}
          invoiceNo={selectedInvoice.invoiceNo.replace('#', '')}
          dateTime={selectedInvoice.dateTime}
          deliveryDate={selectedInvoice.deliveryDate}
          customerName={customerName}
          customerCode={customerCode}
          customerAddress={customerAddress}
          customerPhone={customerPhone}
          customerCategory={customerCategory}
          deliveryRef={`DEL-${selectedInvoice.id.slice(-6).toUpperCase()}`}
          deliveryPartner={selectedInvoice.deliveryPartner}
          totalAmount={selectedInvoice.totalAmount}
          receivedAmount={selectedInvoice.receivedAmount}
          balanceDue={selectedInvoice.balanceDue}
          subtotal={selectedInvoice.subtotal}
          taxAmount={selectedInvoice.taxAmount}
          items={selectedInvoice.items}
          payments={selectedInvoice.payments}
          onBack={() => setSelectedInvoice(null)}
        />
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-white flex flex-col font-sans antialiased text-slate-800 overflow-hidden">
      {/* Device Status Bar */}
      <div className="shrink-0 px-6 pt-3 pb-1 flex items-center justify-between text-xs font-bold text-slate-800 bg-white select-none">
        <span>{liveClock}</span>
        {/* Camera Punch-Hole Notch */}
        <div className="w-4 h-4 rounded-full bg-black -ml-4" />
        {/* Status Icons */}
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
      <div className="shrink-0 px-4 py-3 flex items-center gap-3 bg-white">
        <button
          type="button"
          onClick={onBack ? onBack : () => window.history.back()}
          className="p-1 -ml-1 text-slate-900 hover:text-slate-600 transition cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
        </button>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">
          All Deliveries
        </h1>
      </div>

      {/* Search Input Bar */}
      <div className="shrink-0 px-5 pt-1 pb-3 bg-white">
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by invoice"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-slate-200/90 rounded-2xl pl-11 pr-4 py-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 outline-none shadow-2xs focus:border-slate-400 transition"
          />
        </div>
      </div>

      {/* Sort By Filter Chips */}
      <div className="shrink-0 px-5 pb-3.5 flex items-center gap-2 overflow-x-auto scrollbar-none bg-white">
        <span className="text-xs text-slate-700 font-semibold mr-0.5 shrink-0">
          Sort by:
        </span>
        {[
          { id: 'newest', label: 'Newest first' },
          { id: 'oldest', label: 'Oldest first' },
          { id: 'highest', label: 'Highest invoice' },
          { id: 'lowest', label: 'Lowest invoice' },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setSortBy(chip.id as 'newest' | 'oldest' | 'highest' | 'lowest')}
            className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
              sortBy === chip.id
                ? 'bg-white border-slate-300 text-slate-900 shadow-2xs'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Deliveries List */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-6 space-y-3.5">
        {isLoading ? (
          <div className="bg-[#F8FAFC] rounded-2xl p-6 text-center text-xs text-slate-400 font-medium">
            Loading deliveries...
          </div>
        ) : loadError ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center text-xs text-rose-700 font-medium">
            {loadError}
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="bg-[#F8FAFC] rounded-2xl p-6 text-center text-xs text-slate-400 font-medium">
            No deliveries found.
          </div>
        ) : (
          filteredAndSorted.map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => setSelectedInvoice(item)}
            className="w-full text-left bg-[#F8FAFC] hover:bg-slate-100/90 active:scale-99 rounded-2xl p-4 space-y-2.5 transition cursor-pointer"
          >
            {/* Card Header: Invoice & DateTime */}
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-xs text-slate-900 tracking-tight">
                {item.invoiceNo}
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                {item.dateTime}
              </span>
            </div>

            {/* Cylinder Specs Card (White Pill Box) */}
            <div className="bg-white rounded-xl p-3 border border-slate-100 space-y-2">
              {item.specs.map((spec, sIdx) => (
                <div key={sIdx} className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-slate-900">
                    {spec.cylinderType}:
                  </span>
                  <span className="text-slate-500 font-medium">
                    {spec.details}
                  </span>
                </div>
              ))}
            </div>

            {/* Card Footer: Total Amount & Status Badge */}
            <div className="flex items-center justify-between pt-0.5">
              <div className="text-xs">
                <span className="text-slate-500 font-medium">Total: </span>
                <span className="font-black text-slate-900">{item.totalDisplay}</span>
              </div>
              <div>
                {item.status === 'Paid' && (
                  <span className="bg-[#E8F8EE] text-[#16A34A] font-bold text-[10px] px-2.5 py-0.5 rounded-full inline-block">
                    Paid
                  </span>
                )}
                {item.status === 'Unpaid' && (
                  <span className="bg-[#FEECEC] text-[#DC2626] font-bold text-[10px] px-2.5 py-0.5 rounded-full inline-block">
                    Unpaid
                  </span>
                )}
                {item.status === 'Partial Payment' && (
                  <span className="bg-[#FEF3E7] text-[#D97706] font-bold text-[10px] px-2.5 py-0.5 rounded-full inline-block">
                    Partial Payment
                  </span>
                )}
              </div>
            </div>
          </button>
          ))
        )}
      </div>
    </div>
  );
}
