'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Truck,
  Check,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Building2,
  ArrowUpRight,
  ArrowDownLeft,
  Flame,
  TableProperties,
  X,
  Plus,
  CheckCircle2,
} from 'lucide-react';

interface MovementRecord {
  id: string;
  type: 'delivered' | 'empty-collected' | 'stock-issued' | 'handed-over';
  title: string;
  subtitle: string;
  subDetail?: string;
  time: string;
  badgeText: string;
  badgeStyle: string;
  footerText: string;
  footerStyle?: string;
}

export default function DeliveryStocksScreen() {
  const [filterType, setFilterType] = useState<'all' | 'issued' | 'delivered' | 'empty'>('all');
  const [showAllMovements, setShowAllMovements] = useState(false);
  const [movements, setMovements] = useState<MovementRecord[]>([]);
  const [stocks, setStocks] = useState<
    Array<{ productId: string; productCode: string; label: string; filled: number; empty: number; damaged: number }>
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [totalFilled, setTotalFilled] = useState(0);
  const [totalEmpty, setTotalEmpty] = useState(0);
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [transferType, setTransferType] = useState<'LOAD_VEHICLE' | 'UNLOAD_VEHICLE'>('LOAD_VEHICLE');
  const [selectedProductCode, setSelectedProductCode] = useState('19KG_COMM');
  const [filledQty, setFilledQty] = useState('5');
  const [emptyQty, setEmptyQty] = useState('0');
  const [transferNotes, setTransferNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [driverInfo, setDriverInfo] = useState<{
    name: string;
    partnerCode: string;
    vehicleReg: string;
    vehicleModel?: string;
    depotName?: string;
    status?: string;
  }>({
    name: 'Delivery Partner',
    partnerCode: '...',
    vehicleReg: '—',
    vehicleModel: 'Delivery Van',
    depotName: 'Depot',
    status: 'On Route',
  });

  // Fetch live vehicle inventory on mount & reload
  const fetchInventory = async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/inventory/vehicle');
      if (!res.ok) {
        setLoadError('Could not load vehicle stock.');
        return;
      }
      const result = await res.json();
      if (result.success && result.data?.summary) {
        setTotalFilled(result.data.summary.totalFilled);
        setTotalEmpty(result.data.summary.totalEmpty);
      }
      if (result.success && Array.isArray(result.data?.movements)) {
        setMovements(result.data.movements);
      }
      if (result.success && Array.isArray(result.data?.stocks)) {
        setStocks(result.data.stocks);
      }
    } catch (err) {
      console.warn('Could not load live inventory from database:', err);
      setLoadError('Could not load vehicle stock.');
    }
  };

  useEffect(() => {
    let ignore = false;
    async function loadData() {
      setIsLoading(true);
      setLoadError(null);
      try {
        // 1. Resolve driver and vehicle from session
        try {
          const meRes = await fetch('/api/auth/me');
          if (meRes.ok) {
            const meData = await meRes.json();
            const partner = meData?.data?.partnerProfile;
            const user = meData?.data?.user;
            if ((partner || user) && !ignore) {
              setDriverInfo({
                name: partner?.name || user?.name || 'Delivery Partner',
                partnerCode: partner?.partnerCode || '—',
                vehicleReg: partner?.assignedVehicle?.regNumber || '—',
                vehicleModel: partner?.assignedVehicle?.model || 'Delivery Van',
                depotName: partner?.depot?.name || 'Depot',
                status:
                  partner?.status === 'ACTIVE' || partner?.status === 'ON_DUTY'
                    ? 'On Route'
                    : 'Off Duty',
              });
            }
          }
        } catch (authErr) {
          console.warn('Could not fetch active user for vehicle info:', authErr);
        }

        // 2. Fetch inventory & movement logs for authenticated vehicle
        const res = await fetch('/api/inventory/vehicle');
        if (!res.ok) {
          if (!ignore) setLoadError('Could not load vehicle stock.');
          return;
        }
        const result = await res.json();
        if (!ignore && result.success && result.data?.summary) {
          setTotalFilled(result.data.summary.totalFilled);
          setTotalEmpty(result.data.summary.totalEmpty);
        }
        if (!ignore && result.success && Array.isArray(result.data?.movements)) {
          setMovements(result.data.movements);
        }
        if (!ignore && result.success && Array.isArray(result.data?.stocks)) {
          setStocks(result.data.stocks);
        }
      } catch (err) {
        console.warn('Could not load live inventory from database:', err);
        if (!ignore) setLoadError('Could not load vehicle stock.');
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    loadData();
    return () => {
      ignore = true;
    };
  }, []);

  // Handle reload / shift return handover submit
  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedFilled = parseInt(filledQty || '0', 10) || 0;
    const parsedEmpty = parseInt(emptyQty || '0', 10) || 0;
    if (parsedFilled <= 0 && parsedEmpty <= 0) {
      setToastMsg('Enter at least 1 filled or empty cylinder to submit a request.');
      setTimeout(() => setToastMsg(null), 3500);
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/drivers/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'STOCK_TRANSFER',
          transferType,
          productCode: selectedProductCode,
          filledQuantity: parsedFilled,
          emptyQuantity: parsedEmpty,
          notes: transferNotes || (transferType === 'LOAD_VEHICLE' ? 'Depot truck reload request' : 'End of shift empty return request'),
        }),
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error?.message || 'Failed to submit stock transfer request');
      }

      await fetchInventory();
      setShowHandoverModal(false);
      setTransferNotes('');
      setToastMsg(
        result.data?.message ||
          (transferType === 'LOAD_VEHICLE'
            ? `Reload request (${filledQty} filled) sent to Depot Admin!`
            : `Empty return request (${emptyQty} empty) sent to Depot Admin!`)
      );
      setTimeout(() => setToastMsg(null), 3500);
    } catch (err) {
      setToastMsg(err instanceof Error ? err.message : 'Error syncing stock handover');
      setTimeout(() => setToastMsg(null), 3500);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredMovements = useMemo(() => {
    if (filterType === 'all') return movements;
    if (filterType === 'issued') return movements.filter((m) => m.type === 'stock-issued');
    if (filterType === 'delivered') return movements.filter((m) => m.type === 'delivered');
    if (filterType === 'empty') return movements.filter((m) => m.type === 'empty-collected' || m.type === 'handed-over');
    return movements;
  }, [filterType, movements]);

  const visibleMovements = showAllMovements ? filteredMovements : filteredMovements.slice(0, 6);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#F8FAFC] overflow-hidden">
      {/* Screen Header */}
      <div className="shrink-0 px-5 pt-3 pb-3 bg-white border-b border-slate-100 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            My Stocks
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            View your filled and empty stock by category.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowHandoverModal(true)}
          className="inline-flex items-center gap-1.5 bg-[#BC0118] hover:bg-red-800 text-white font-bold text-[11px] px-3 py-1.5 rounded-xl shadow-2xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Request / Return</span>
        </button>
      </div>

      {toastMsg && (
        <div className="bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 text-center flex items-center justify-center gap-1.5 shadow-md animate-in slide-in-from-top duration-200">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-4 pb-6">
        {/* Driver & Vehicle Info Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900 leading-tight">
                {driverInfo.name}
              </h2>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {driverInfo.partnerCode} • {driverInfo.vehicleModel} ({driverInfo.vehicleReg})
              </p>
            </div>
          </div>
          <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2.5 py-1 rounded-full">
            {driverInfo.status}
          </span>
        </div>

        {/* Stock Summary Row (Filled & Empty) */}
        <div className="grid grid-cols-2 gap-3.5">
          {/* Card 1: Filled Stock */}
          <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Flame className="w-4 h-4 stroke-[2.2]" />
              </div>
              <span className="bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-md">
                Ready
              </span>
            </div>
            <div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">{totalFilled}</p>
              <p className="text-xs font-black text-slate-900 leading-tight mt-0.5">
                Filled Stock
              </p>
              <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                In Your Custody
              </p>
            </div>
          </div>

          {/* Card 2: Empty Stock */}
          <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <RefreshCw className="w-4 h-4 stroke-[2.2]" />
              </div>
              <span className="bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-md">
                Returns
              </span>
            </div>
            <div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">{totalEmpty}</p>
              <p className="text-xs font-black text-slate-900 leading-tight mt-0.5">
                Empty Stock
              </p>
              <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                From Customers
              </p>
            </div>
          </div>
        </div>

        {/* Category-wise Stock Details Section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TableProperties className="w-4 h-4 text-[#BC0118]" />
              <h3 className="text-sm font-black text-slate-900 leading-tight">
                Category-wise Stock<br className="hidden sm:inline" /> Details
              </h3>
            </div>
            <span className="bg-blue-50/70 text-blue-700 text-[10px] font-bold px-2.5 py-1 rounded-full">
              Admin Master Catalog
            </span>
          </div>

          {/* Category Cards (Dynamic from /api/inventory/vehicle) */}
          <div className="space-y-2.5">
            {isLoading ? (
              <div className="bg-white rounded-2xl p-6 border border-slate-100 text-center text-xs text-slate-400 font-medium">
                Loading vehicle stock breakdown...
              </div>
            ) : stocks.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 border border-slate-100 text-center text-xs text-slate-400 font-medium">
                No cylinder stock assigned to this vehicle yet.
              </div>
            ) : (
              stocks.map((item, idx) => (
                <div
                  key={item.productId}
                  className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          idx === 0 ? 'bg-[#BC0118]' : 'bg-slate-600'
                        }`}
                      />
                      <span className="text-xs font-black text-slate-900">
                        {item.label}
                      </span>
                    </div>
                    <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-md">
                      {item.productCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-[#F1F4FA] rounded-xl p-2.5 flex items-center justify-between">
                      <div>
                        <span className="block text-[9px] font-bold text-slate-400 uppercase">
                          Filled Stock
                        </span>
                        <span className="text-xs font-black text-slate-900">{item.filled} cyl</span>
                      </div>
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
                          item.filled <= 2
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {item.filled <= 2 ? 'Low' : 'Optimal'}
                      </span>
                    </div>
                    <div className="bg-[#F1F4FA] rounded-xl p-2.5 flex items-center justify-between">
                      <div>
                        <span className="block text-[9px] font-bold text-slate-400 uppercase">
                          Empty Stock
                        </span>
                        <span className="text-xs font-black text-slate-900">{item.empty} cyl</span>
                      </div>
                      <span className="bg-blue-100/70 text-blue-700 text-[9px] font-bold px-1.5 py-0.5 rounded-md">
                        Custody
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Filter Chips Strip for Movements */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-2">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`text-xs px-3.5 py-1.5 rounded-full font-bold whitespace-nowrap transition cursor-pointer ${
              filterType === 'all'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-blue-50/80 text-slate-700 hover:bg-blue-100/70'
            }`}
          >
            All ({movements.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('issued')}
            className={`text-xs px-3.5 py-1.5 rounded-full font-bold whitespace-nowrap transition cursor-pointer ${
              filterType === 'issued'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-blue-50/80 text-slate-700 hover:bg-blue-100/70'
            }`}
          >
            Stock Issued
          </button>
          <button
            type="button"
            onClick={() => setFilterType('delivered')}
            className={`text-xs px-3.5 py-1.5 rounded-full font-bold whitespace-nowrap transition cursor-pointer ${
              filterType === 'delivered'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-blue-50/80 text-slate-700 hover:bg-blue-100/70'
            }`}
          >
            Delivered
          </button>
          <button
            type="button"
            onClick={() => setFilterType('empty')}
            className={`text-xs px-3.5 py-1.5 rounded-full font-bold whitespace-nowrap transition cursor-pointer ${
              filterType === 'empty'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-blue-50/80 text-slate-700 hover:bg-blue-100/70'
            }`}
          >
            Empty Collected
          </button>
        </div>

        {/* Movements Activity List */}
        <div className="space-y-2.5">
          {isLoading ? (
            <div className="bg-white rounded-2xl p-6 border border-slate-100 text-center text-xs text-slate-400 font-medium">
              Loading stock movements...
            </div>
          ) : loadError ? (
            <div className="bg-rose-50 rounded-2xl p-4 border border-rose-200 text-center text-xs text-rose-700 font-medium">
              {loadError}
            </div>
          ) : visibleMovements.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 border border-slate-100 text-center text-xs text-slate-400 font-medium">
              No stock movements recorded yet.
            </div>
          ) : (
            visibleMovements.map((mov) => (
              <div
                key={mov.id}
                className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-2xs flex items-center justify-between transition hover:shadow-xs"
              >
                <div className="flex items-center gap-3">
                  {mov.type === 'delivered' && (
                    <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                      <ArrowUpRight className="w-4 h-4 stroke-[2.4]" />
                    </div>
                  )}
                  {mov.type === 'empty-collected' && (
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <ArrowDownLeft className="w-4 h-4 stroke-[2.4]" />
                    </div>
                  )}
                  {mov.type === 'stock-issued' && (
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4 stroke-[2.8]" />
                    </div>
                  )}
                  {mov.type === 'handed-over' && (
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4 stroke-[2.2]" />
                    </div>
                  )}

                  <div>
                    <h4 className="text-xs font-black text-slate-900">{mov.title}</h4>
                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                      {mov.subtitle}
                    </p>
                    {mov.subDetail && (
                      <p className="text-[10px] text-slate-400 font-medium">
                        {mov.subDetail}
                      </p>
                    )}
                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                      {mov.time}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className={`inline-block text-[10px] font-black px-2 py-0.5 rounded-md ${mov.badgeStyle}`}>
                    {mov.badgeText}
                  </span>
                  <p className={`text-[10px] font-medium mt-1 ${mov.footerStyle || 'text-slate-400'}`}>
                    {mov.footerText}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

        {/* View All Movements Link */}
        {filteredMovements.length > 6 && (
          <div className="pt-1 pb-4 text-center">
            <button
              type="button"
              onClick={() => setShowAllMovements(!showAllMovements)}
              className="text-xs font-bold text-[#BC0118] hover:text-red-800 transition inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{showAllMovements ? 'Show Fewer Movements' : `View All Movements (${filteredMovements.length})`}</span>
              {showAllMovements ? (
                <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Stock Handover / Reload Modal */}
      {showHandoverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4">
          <div className="w-full max-w-[400px] bg-white rounded-3xl p-5 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Depot Stock Transfer
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  Van {driverInfo.vehicleReg} ↔ {driverInfo.depotName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHandoverModal(false)}
                className="p-1 text-slate-400 hover:text-black cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleHandoverSubmit} className="space-y-3.5 text-xs">
              {/* Transfer Type */}
              <div>
                <label className="text-slate-800 font-bold block mb-1">
                  Transfer Direction
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTransferType('LOAD_VEHICLE')}
                    className={`py-2 px-3 rounded-xl font-bold border transition cursor-pointer text-center ${
                      transferType === 'LOAD_VEHICLE'
                        ? 'bg-[#BC0118] text-white border-[#BC0118]'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    + Reload (Load Van)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferType('UNLOAD_VEHICLE')}
                    className={`py-2 px-3 rounded-xl font-bold border transition cursor-pointer text-center ${
                      transferType === 'UNLOAD_VEHICLE'
                        ? 'bg-[#BC0118] text-white border-[#BC0118]'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    - Return (Unload Van)
                  </button>
                </div>
              </div>

              {/* Cylinder Type */}
              <div>
                <label className="text-slate-800 font-bold block mb-1">
                  Cylinder Specification
                </label>
                <select
                  value={selectedProductCode}
                  onChange={(e) => setSelectedProductCode(e.target.value)}
                  className="w-full bg-[#F1F4FA] border-0 rounded-xl px-3.5 py-2.5 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                >
                  <option value="19KG_COMM">19 KG Commercial LPG (Red)</option>
                  <option value="47.5KG_IND">47.5 KG Bulk Jumbo Cylinder</option>
                  <option value="25KG_COMM">25.0 KG Commercial / Industrial LPG</option>
                  <option value="14.2KG_DOM">14.2 KG Domestic LPG</option>
                  <option value="5KG_DOM">5 KG Domestic / Mini Commercial LPG</option>
                </select>
              </div>

              {/* Quantities */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-800 font-bold block mb-1">
                    Filled Cylinders
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={filledQty}
                    onChange={(e) => setFilledQty(e.target.value)}
                    className="w-full bg-[#F1F4FA] border-0 rounded-xl px-3.5 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
                <div>
                  <label className="text-slate-800 font-bold block mb-1">
                    Empty Cylinders
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={emptyQty}
                    onChange={(e) => setEmptyQty(e.target.value)}
                    className="w-full bg-[#F1F4FA] border-0 rounded-xl px-3.5 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="text-slate-800 font-bold block mb-1">
                  Transfer Note / Gate Pass #
                </label>
                <input
                  type="text"
                  placeholder="e.g. Gate Pass #GP-20261102"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  className="w-full bg-[#F1F4FA] border-0 rounded-xl px-3.5 py-2 text-slate-900 font-medium placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowHandoverModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-[#BC0118] hover:bg-red-800 text-white font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && (
                    <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  )}
                  <span>{isSubmitting ? 'Sending...' : 'Send Transfer Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
