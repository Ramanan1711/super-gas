'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Search, Phone, MapPin, ChevronRight, X, Package } from 'lucide-react';
import CustomerDetailScreen from './CustomerDetailScreen';
import type { Delivery, DeliveryStats } from './DeliveryScreen';

interface CustomersTabScreenProps {
  deliveries: Delivery[];
  stats: DeliveryStats;
  onStartDelivery: (delivery: Delivery) => void;
  getInitials: (name: string) => string;
}

interface CustomerItem {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  type: string;
  customerType?: string;
  currentBalance?: number;
  cylinderType: string;
  quantity: number;
  amount: number;
  matchedDelivery?: Delivery;
}

export default function CustomersTabScreen({
  deliveries,
  stats,
  onStartDelivery,
  getInitials,
}: CustomersTabScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerForDetail, setSelectedCustomerForDetail] = useState<CustomerItem | null>(null);
  const [apiCustomers, setApiCustomers] = useState<CustomerItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let ignore = false;
    async function loadCustomers() {
      try {
        const res = await fetch('/api/customers?limit=100');
        if (!res.ok) return;
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        if (!ignore) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setApiCustomers(rows.map((c: any) => ({
            id: c.id,
            code: c.customerCode || `CUS-${String(c.id).slice(-5).toUpperCase()}`,
            name: c.name,
            phone: c.phone,
            address: c.address || 'Madurai, Tamil Nadu',
            type: c.type || c.customerType || 'Commercial',
            customerType: c.customerType || undefined,
            currentBalance: Number(c.currentBalance || 0),
            cylinderType:
              c.customerType === 'DOMESTIC' || c.type === 'Domestic'
                ? '14.2 kg Domestic'
                : '19kg Commercial',
            quantity: 1,
            amount: 0,
          })));
        }
      } catch {
        // ignore fetch error
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    loadCustomers();
    return () => {
      ignore = true;
    };
  }, []);

  // Merge live API customers with any active deliveries
  const allCustomers: CustomerItem[] = useMemo(() => {
    const list: CustomerItem[] = apiCustomers.map((cust) => {
      const match = deliveries.find(
        (d) =>
          d.status === 'PENDING' &&
          (d.customerId === cust.id ||
            d.customer.name.toLowerCase() === cust.name.toLowerCase())
      );
      return match
        ? {
            ...cust,
            currentBalance:
              Number((match.customer as { currentBalance?: number })?.currentBalance ?? 0) ||
              cust.currentBalance,
            cylinderType: match.cylinderType || cust.cylinderType,
            quantity: match.quantity || cust.quantity,
            amount: match.amount || cust.amount,
            matchedDelivery: match,
          }
        : cust;
    });

    // Include any delivery customers not yet in apiCustomers
    deliveries.forEach((d, idx) => {
      const alreadyInList = list.some(
        (c) => c.id === d.customerId || c.name.toLowerCase() === d.customer.name.toLowerCase()
      );
      if (!alreadyInList) {
        list.push({
          id: d.customerId || d.id,
          code: d.customer.customerCode || `CUS-${String(idx + 1).padStart(5, '0')}`,
          name: d.customer.name,
          phone: d.customer.phone,
          address: d.customer.address || 'Madurai, Tamil Nadu',
          type: d.customer.type || 'Commercial',
          cylinderType: d.cylinderType || '19kg Commercial',
          quantity: d.quantity || 1,
          amount: d.amount || 0,
          matchedDelivery: d,
        });
      }
    });

    return list;
  }, [apiCustomers, deliveries]);

  // Filter based on search query
  const filteredCustomers = useMemo(() => {
    if (!searchQuery.trim()) return allCustomers;
    const q = searchQuery.toLowerCase().trim();
    return allCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [allCustomers, searchQuery]);

  // Handle Delivery action
  const handleDeliveryClick = async (cust: CustomerItem) => {
    if (cust.matchedDelivery) {
      onStartDelivery(cust.matchedDelivery);
      return;
    }

    let resolvedBalance = cust.currentBalance ?? 0;
    if (resolvedBalance <= 0) {
      try {
        const res = await fetch(`/api/deliveries/history?customerId=${encodeURIComponent(cust.id)}`);
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json?.data?.customerOutstandingBalance !== undefined) {
            resolvedBalance = Math.max(0, Number(json.data.customerOutstandingBalance || 0));
          }
        }
      } catch {
        // ignore lookup failure and use fallback balance
      }
    }

    const fallbackDelivery: Delivery = {
      id: cust.id,
      customerId: cust.id,
      customer: {
        id: cust.id,
        name: cust.name,
        phone: cust.phone,
        address: cust.address,
        type: cust.type,
        customerType: cust.customerType,
        customerCode: cust.code,
        currentBalance: resolvedBalance,
      },
      status: 'PENDING',
      cylinderType: cust.cylinderType,
      quantity: cust.quantity,
      emptyCollected: 0,
      amount: cust.amount,
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      notes: null,
      deliveredAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onStartDelivery(fallbackDelivery);
  };

  if (selectedCustomerForDetail) {
    return (
      <CustomerDetailScreen
        customer={selectedCustomerForDetail}
        onBack={() => setSelectedCustomerForDetail(null)}
        onStartDelivery={(delivery) => {
          setSelectedCustomerForDetail(null);
          onStartDelivery(delivery);
        }}
      />
    );
  }

  return (
    <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-[26px] font-black text-slate-900 tracking-tight leading-tight">
          Customers
        </h1>
        <p className="text-xs sm:text-[13px] text-slate-500 font-normal mt-1">
          Select a customer to make a delivery
        </p>
      </div>

      {/* Search Input Box */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xs focus-within:ring-2 focus-within:ring-red-500 focus-within:border-transparent transition">
        <Search className="w-5 h-5 text-slate-400 stroke-[2] shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search customer"
          className="w-full text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* MY CUSTOMERS Card */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3.5">
        {/* Header Row */}
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-wider text-slate-800 uppercase">
            MY CUSTOMERS
          </h2>
          <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500 bg-white border border-slate-200/90 rounded-lg shadow-2xs">
            On Van / Custody
          </div>
        </div>

        {/* 4 KPI Cards in 2x2 Grid */}
        <div className="grid grid-cols-2 gap-3">
          {/* TOTAL CUSTOMERS */}
          <div className="bg-white rounded-xl p-3.5 border border-slate-100 shadow-2xs">
            <span className="text-[11px] font-bold tracking-wider text-slate-900 uppercase block">
              TOTAL CUSTOMERS
            </span>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 tracking-tight">
              {apiCustomers.length > 0 ? apiCustomers.length : new Set(deliveries.map((d) => d.customerId)).size}
            </p>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Assigned to me
            </p>
          </div>

          {/* ACTIVE CUSTOMERS */}
          <div className="bg-white rounded-xl p-3.5 border border-slate-100 shadow-2xs">
            <span className="text-[11px] font-bold tracking-wider text-slate-900 uppercase block">
              ACTIVE CUSTOMERS
            </span>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 tracking-tight">
              {apiCustomers.length > 0 ? apiCustomers.length : new Set(deliveries.map((d) => d.customerId)).size}
            </p>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Currently active
            </p>
          </div>

          {/* OUTSTANDING / PENDING */}
          <div className="bg-white rounded-xl p-3.5 border border-slate-100 shadow-2xs">
            <span className="text-[11px] font-bold tracking-wider text-slate-900 uppercase block">
              PENDING TODAY
            </span>
            <p className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tracking-tight">
              ₹ {deliveries
                .filter((d) => d.status !== 'DELIVERED' || d.paymentStatus !== 'PAID')
                .reduce((sum, d) => sum + Number(d.amount || 0), 0)
                .toLocaleString('en-IN')}
            </p>
            <p className="text-xs text-[#DC2626] font-semibold mt-0.5">
              {deliveries.filter((d) => d.status !== 'DELIVERED').length} pending stops
            </p>
          </div>

          {/* DELIVERED TODAY */}
          <div className="bg-white rounded-xl p-3.5 border border-slate-100 shadow-2xs">
            <span className="text-[11px] font-bold tracking-wider text-slate-900 uppercase block">
              DELIVERED TODAY
            </span>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 tracking-tight">
              {stats.completedDeliveries}
            </p>
            <p className="text-xs text-[#16A34A] font-semibold mt-0.5">
              Completed deliveries
            </p>
          </div>
        </div>
      </div>

      {/* CUSTOMERS Section */}
      <div className="space-y-3 pt-1 pb-4">
        <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-1">
          CUSTOMERS
        </h3>

        {isLoading ? (
          <div className="text-center py-10 bg-white rounded-2xl border border-slate-200/80 p-6 text-xs font-semibold text-slate-400">
            Loading customers...
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-200 p-6">
            <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No customers found</p>
            <p className="text-xs text-slate-400 mt-1">Try adjusting your search query.</p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredCustomers.map((cust) => (
              <div
                key={cust.id}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3 transition hover:border-slate-300"
              >
                {/* Top Row: Customer Name, Code & Red Initials Avatar */}
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerForDetail(cust)}
                    className="min-w-0 text-left group cursor-pointer"
                  >
                    <h4 className="text-base font-extrabold text-slate-900 tracking-tight leading-tight truncate group-hover:text-[#E81B24] transition">
                      {cust.name}
                    </h4>
                    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold text-slate-500 bg-white border border-slate-200/80 mt-1">
                      {cust.code}
                    </span>
                  </button>

                  {/* Red Initials Circle Avatar */}
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerForDetail(cust)}
                    className="w-10 h-10 rounded-full bg-[#BC0118] hover:bg-red-700 active:scale-95 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-2xs cursor-pointer transition"
                    title="View Customer Details"
                    aria-label={`View details for ${cust.name}`}
                  >
                    {getInitials(cust.name)}
                  </button>
                </div>

                {/* Contact & Address Section */}
                <div className="space-y-1.5 pt-0.5">
                  {/* Phone */}
                  <div className="flex items-center gap-2 text-slate-600">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[2]" />
                    <span className="text-xs font-medium tracking-wide">
                      {cust.phone}
                    </span>
                  </div>

                  {/* Address */}
                  <div className="flex items-start gap-2 text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5 stroke-[2]" />
                    <p className="text-xs font-normal text-slate-500 leading-snug">
                      {cust.address}
                    </p>
                  </div>
                </div>

                {/* Bottom Row: Red Delivery Button */}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => handleDeliveryClick(cust)}
                    className="bg-[#E81B24] hover:bg-red-700 active:scale-95 text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1 shadow-xs cursor-pointer transition"
                  >
                    <span>Delivery</span>
                    <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
