'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import AdminSidebar from './AdminSidebar';
import AdminProfileBranchMenu from './AdminProfileBranchMenu';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { useAdminPermissions } from '@/hooks/useAdminPermissions';
import {
  Truck,
  MapPin,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  PackageCheck,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Route,
  RefreshCw,
} from 'lucide-react';

interface PartnerOption {
  id: string;
  partnerCode: string;
  name: string;
  status: string;
  depotId?: string | null;
  assignedVehicle?: { id: string; regNumber: string; model: string; capacity: number } | null;
}

interface VehicleOption {
  id: string;
  regNumber: string;
  model: string;
  capacity: number;
  depotId?: string | null;
}

interface CustomerOption {
  id: string;
  customerCode: string | null;
  name: string;
  businessName: string | null;
  route: string | null;
}

interface ProductOption {
  id: string;
  code: string;
  label: string;
  unitPrice: number;
}

interface TripTaskRecord {
  id: string;
  sequence: number;
  status: string;
  notes: string | null;
  customer: { id: string; customerCode: string | null; name: string; address: string | null };
  items: {
    id: string;
    filledDelivered: number;
    product: { id: string; label: string };
  }[];
}

interface TripRecord {
  id: string;
  tripNumber: string;
  shiftDate: string;
  routeName: string;
  status: string;
  partner: { id: string; partnerCode: string; name: string };
  vehicle: { id: string; regNumber: string; model: string };
  tasks: TripTaskRecord[];
}

interface StopDraft {
  draftId: string;
  customerId: string;
  productId: string;
  quantity: number;
  notes: string;
}

export default function AdminDispatchPage() {
  const { can } = useAdminPermissions();
  const { selectedBranch } = useAdminBranch();
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [partners, setPartners] = useState<PartnerOption[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [depotName, setDepotName] = useState<string>('Central Depot');

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Trip creation form state
  const [partnerId, setPartnerId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [routeName, setRouteName] = useState('');
  const [shiftDate, setShiftDate] = useState('');
  const [loadStockToVehicle, setLoadStockToVehicle] = useState(true);
  const [stops, setStops] = useState<StopDraft[]>([]);

  const loadDispatchData = async () => {
    setIsLoading(true);
    try {
      const branchQuery =
        selectedBranch !== 'ALL' ? `?branch=${encodeURIComponent(selectedBranch)}` : '';
      const res = await fetch(`/api/admin/trips${branchQuery}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to load dispatch data');
      }
      const d = json.data;
      setTrips(d.trips || []);
      setPartners(d.partners || []);
      setVehicles(d.vehicles || []);
      setCustomers(d.customers || []);
      setProducts(d.products || []);
      if (d.depot?.name) setDepotName(d.depot.name);

      // Initialize defaults if empty
      if (d.partners?.length > 0 && !partnerId) {
        const firstP = d.partners[0];
        setPartnerId(firstP.id);
        if (firstP.assignedVehicle?.id) {
          setVehicleId(firstP.assignedVehicle.id);
        } else if (d.vehicles?.length > 0) {
          setVehicleId(d.vehicles[0].id);
        }
      }
      if (d.customers?.length > 0 && d.products?.length > 0 && stops.length === 0) {
        setStops([
          {
            draftId: 'stop-initial',
            customerId: d.customers[0].id,
            productId: d.products[0].id,
            quantity: 2,
            notes: '',
          },
        ]);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not load dispatch data.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    async function init() {
      try {
        const branchQuery =
          selectedBranch !== 'ALL' ? `?branch=${encodeURIComponent(selectedBranch)}` : '';
        const res = await fetch(`/api/admin/trips${branchQuery}`);
        const json = await res.json();
        if (ignore) return;
        setShiftDate((prev) => prev || new Date().toISOString().slice(0, 10));
        if (!res.ok || !json.success) {
          throw new Error(json.error?.message || 'Failed to load dispatch data');
        }
        const d = json.data;
        setTrips(d.trips || []);
        setPartners(d.partners || []);
        setVehicles(d.vehicles || []);
        setCustomers(d.customers || []);
        setProducts(d.products || []);
        if (d.depot?.name) setDepotName(d.depot.name);

        if (d.partners?.length > 0) {
          const firstP = d.partners[0];
          setPartnerId(firstP.id);
          if (firstP.assignedVehicle?.id) {
            setVehicleId(firstP.assignedVehicle.id);
          } else if (d.vehicles?.length > 0) {
            setVehicleId(d.vehicles[0].id);
          } else {
            setVehicleId('');
          }
        } else {
          setPartnerId('');
          setVehicleId(d.vehicles?.[0]?.id || '');
        }
        if (d.customers?.length > 0 && d.products?.length > 0) {
          setStops([
            {
              draftId: 'stop-initial',
              customerId: d.customers[0].id,
              productId: d.products[0].id,
              quantity: 2,
              notes: '',
            },
          ]);
        } else {
          setStops([]);
        }
      } catch (err) {
        if (!ignore) {
          setBanner({
            type: 'error',
            text: err instanceof Error ? err.message : 'Could not load dispatch data.',
          });
        }
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    init();
    return () => {
      ignore = true;
    };
  }, [selectedBranch]);

  const handlePartnerChange = (newPartnerId: string) => {
    setPartnerId(newPartnerId);
    const matched = partners.find((p) => p.id === newPartnerId);
    if (matched?.assignedVehicle?.id) {
      setVehicleId(matched.assignedVehicle.id);
      return;
    }
    const eligible = matched?.depotId
      ? vehicles.filter((v) => !v.depotId || v.depotId === matched.depotId)
      : vehicles;
    setVehicleId(eligible[0]?.id || '');
  };

  const addStop = () => {
    if (customers.length === 0 || products.length === 0) return;
    setStops((prev) => [
      ...prev,
      {
        draftId: `stop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        customerId: customers[0].id,
        productId: products[0].id,
        quantity: 1,
        notes: '',
      },
    ]);
  };

  const removeStop = (draftId: string) => {
    setStops((prev) => prev.filter((s) => s.draftId !== draftId));
  };

  const moveStop = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= stops.length) return;
    setStops((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const updateStop = (draftId: string, patch: Partial<StopDraft>) => {
    setStops((prev) => prev.map((s) => (s.draftId === draftId ? { ...s, ...patch } : s)));
  };

  const stockLoadSummary = useMemo(() => {
    const totals = new Map<string, { label: string; qty: number }>();
    for (const stop of stops) {
      const prod = products.find((p) => p.id === stop.productId);
      if (!prod) continue;
      const existing = totals.get(prod.id);
      totals.set(prod.id, {
        label: prod.label,
        qty: (existing?.qty || 0) + (Number(stop.quantity) || 0),
      });
    }
    return Array.from(totals.values());
  }, [stops, products]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setFormFeedback(null);

    if (!partnerId) {
      const msg = 'Please select a delivery partner.';
      setBanner({ type: 'error', text: msg });
      setFormFeedback({ type: 'error', text: msg });
      return;
    }
    if (!vehicleId) {
      const msg = 'Please select an assigned vehicle.';
      setBanner({ type: 'error', text: msg });
      setFormFeedback({ type: 'error', text: msg });
      return;
    }
    if (routeName.trim().length < 2) {
      const msg = 'Please enter a Route Name (at least 2 characters), e.g. "Madurai North".';
      setBanner({ type: 'error', text: msg });
      setFormFeedback({ type: 'error', text: msg });
      return;
    }
    if (stops.length === 0) {
      const msg = 'Please add at least one delivery stop.';
      setBanner({ type: 'error', text: msg });
      setFormFeedback({ type: 'error', text: msg });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/admin/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId,
          vehicleId,
          routeName: routeName.trim(),
          shiftDate,
          loadStockToVehicle,
          stops: stops.map((s, idx) => ({
            customerId: s.customerId,
            sequence: idx + 1,
            notes: s.notes.trim() || undefined,
            items: [{ productId: s.productId, quantity: Number(s.quantity) || 1 }],
          })),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to create dispatch trip');
      }

      const okMsg = json.data?.message || 'Trip created and vehicle stock loaded successfully.';
      setBanner({ type: 'success', text: okMsg });
      setFormFeedback({ type: 'success', text: okMsg });
      setRouteName('');
      await loadDispatchData();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to create trip.';
      setBanner({ type: 'error', text: errMsg });
      setFormFeedback({ type: 'error', text: errMsg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateTripStatus = async (tripId: string, status: 'COMPLETED' | 'CANCELLED') => {
    try {
      const res = await fetch('/api/admin/trips', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tripId, status }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setBanner({ type: 'success', text: `Trip marked as ${status}.` });
        await loadDispatchData();
      } else {
        setBanner({
          type: 'error',
          text: json?.error?.message || 'Failed to update trip status.',
        });
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Network error updating trip status.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-800 font-sans antialiased">
      <AdminSidebar
        activeItem="Dispatch & Trips"
        className="sticky top-0 h-screen z-30 border-r border-slate-200/90 rounded-none shrink-0"
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200/90 px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2 text-xs">
            <span className="w-4 h-4 rounded-full bg-[#E81B24] inline-block shrink-0"></span>
            <Link href="/admin" className="text-slate-500 hover:text-slate-800 font-medium transition">
              Dashboard
            </Link>
            <span className="text-slate-400">/</span>
            <span className="text-slate-900 font-extrabold">Dispatch &amp; Trips</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 bg-[#DCFCE7] text-[#16A34A] text-xs font-bold px-3 py-1 rounded-full shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse"></span>
              <span>Agency: Operational</span>
            </span>
            <AdminProfileBranchMenu />
          </div>
        </header>

        <main className="p-6 sm:p-8 space-y-6 max-w-[1600px] w-full mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Trip &amp; Dispatch Assignment
            </h1>
            <p className="text-sm text-slate-500 font-medium mt-0.5">
              Create daily delivery trips, sequence customer stops, and load vehicle stock from {depotName}.
            </p>
          </div>
          <button
            type="button"
            onClick={loadDispatchData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {banner && (
          <div
            className={`rounded-2xl p-4 border flex items-center gap-3 text-xs font-semibold ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Create Trip & Load Vehicle Form */}
          <form
            onSubmit={handleCreateTrip}
            className="xl:col-span-6 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-2xs space-y-5"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-red-50 text-[#BC0118] flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">New Daily Dispatch Trip</h2>
                <p className="text-xs text-slate-400 font-medium">
                  Assign driver, vehicle, stops, and depot stock transfer
                </p>
              </div>
            </div>

            {/* Partner & Vehicle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Delivery Partner
                </label>
                <select
                  value={partnerId}
                  onChange={(e) => handlePartnerChange(e.target.value)}
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-red-500"
                >
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.partnerCode} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Assigned Vehicle
                </label>
                <select
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-red-500"
                >
                  {(() => {
                    const selectedPartner = partners.find((p) => p.id === partnerId);
                    const eligibleVehicles =
                      selectedPartner?.depotId
                        ? vehicles.filter(
                            (v) => !v.depotId || v.depotId === selectedPartner.depotId
                          )
                        : vehicles;
                    return eligibleVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.regNumber} ({v.model})
                      </option>
                    ));
                  })()}
                </select>
              </div>
            </div>

            {/* Route & Shift Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Route className="w-3.5 h-3.5" />
                  <span>Route Name *</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={routeName}
                  onChange={(e) => {
                    setRouteName(e.target.value);
                    if (formFeedback) setFormFeedback(null);
                  }}
                  placeholder="e.g. Madurai North Commercial"
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:border-red-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Shift Date</span>
                </label>
                <input
                  type="date"
                  value={shiftDate}
                  onChange={(e) => setShiftDate(e.target.value)}
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-red-500"
                />
              </div>
            </div>

            {/* Sequenced Stops */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Sequenced Delivery Stops ({stops.length})
                </span>
                <button
                  type="button"
                  onClick={addStop}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#BC0118] hover:text-red-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Stop</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {stops.map((stop, idx) => (
                  <div
                    key={stop.draftId}
                    className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-900">
                        <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] flex items-center justify-center">
                          {idx + 1}
                        </span>
                        Stop #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveStop(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveStop(idx, 1)}
                          disabled={idx === stops.length - 1}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        {stops.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeStop(stop.draftId)}
                            className="p-1 text-rose-400 hover:text-rose-600 cursor-pointer"
                            title="Remove stop"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <select
                        value={stop.customerId}
                        onChange={(e) => updateStop(stop.draftId, { customerId: e.target.value })}
                        className="sm:col-span-6 bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none"
                      >
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} {c.customerCode ? `(${c.customerCode})` : ''}
                          </option>
                        ))}
                      </select>

                      <select
                        value={stop.productId}
                        onChange={(e) => updateStop(stop.draftId, { productId: e.target.value })}
                        className="sm:col-span-4 bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        min={1}
                        value={stop.quantity}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          updateStop(stop.draftId, {
                            quantity: Number.isNaN(parsed) ? 1 : Math.max(1, parsed),
                          });
                        }}
                        className="sm:col-span-2 bg-white border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-900 outline-none text-center"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Auto-Load Stock Toggle & Summary */}
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 space-y-2">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <PackageCheck className="w-4 h-4 text-emerald-700" />
                  <span>Auto-load required cylinders from Depot to Vehicle</span>
                </div>
                <input
                  type="checkbox"
                  checked={loadStockToVehicle}
                  onChange={(e) => setLoadStockToVehicle(e.target.checked)}
                  className="h-4 w-4 accent-emerald-700"
                />
              </label>
              {loadStockToVehicle && stockLoadSummary.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {stockLoadSummary.map((item) => (
                    <span
                      key={item.label}
                      className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-emerald-800"
                    >
                      {item.qty}x {item.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {formFeedback && (
              <div
                className={`rounded-xl p-3 border text-xs font-bold flex items-center gap-2 ${
                  formFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {formFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{formFeedback.text}</span>
              </div>
            )}

            {!can('dispatch.create') && (
              <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Read-only access: dispatch creation permission is required to create trips.
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !can('dispatch.create')}
              className="w-full py-3 rounded-xl bg-[#BC0118] hover:bg-red-700 text-white font-bold text-xs shadow-sm transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Creating Trip & Loading Stock...' : 'Create Trip & Dispatch Vehicle'}
            </button>
          </form>

          {/* Right: Active & Recent Trips List */}
          <div className="xl:col-span-6 space-y-4">
            <h2 className="text-base font-black text-slate-900">
              Active &amp; Recent Trips ({trips.length})
            </h2>

            {isLoading ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center text-xs text-slate-400 font-medium">
                Loading dispatch trips...
              </div>
            ) : trips.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center text-xs text-slate-400 font-medium">
                No dispatch trips created yet.
              </div>
            ) : (
              trips.map((trip) => {
                const completedStops = trip.tasks.filter((t) => t.status === 'COMPLETED').length;
                return (
                  <div
                    key={trip.id}
                    className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-900">{trip.tripNumber}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              trip.status === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : trip.status === 'CANCELLED'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {trip.status}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-800 mt-0.5">{trip.routeName}</p>
                        <p className="text-[11px] text-slate-500 font-medium">
                          {trip.partner.partnerCode} ({trip.partner.name}) • {trip.vehicle.regNumber}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-black text-slate-900">
                          {completedStops}/{trip.tasks.length} Stops
                        </span>
                        <p className="text-[10px] text-slate-400">
                          {new Date(trip.shiftDate).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      </div>
                    </div>

                    {/* Sequenced Tasks */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      {trip.tasks.map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center justify-between text-xs bg-[#F8FAFC] rounded-xl px-3 py-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-bold text-slate-900 shrink-0">#{task.sequence}</span>
                            <span className="font-semibold text-slate-700 truncate">
                              {task.customer.name}
                            </span>
                            <span className="text-[10px] text-slate-400 truncate">
                              ({task.items.map((i) => `${i.filledDelivered}x ${i.product.label}`).join(', ')})
                            </span>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                              task.status === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : task.status === 'RESCHEDULED'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {task.status}
                          </span>
                        </div>
                      ))}
                    </div>

                    {trip.status === 'IN_PROGRESS' && can('dispatch.create') && (
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateTripStatus(trip.id, 'COMPLETED')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold cursor-pointer"
                        >
                          Mark Completed
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateTripStatus(trip.id, 'CANCELLED')}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer"
                        >
                          Cancel Trip
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </main>
      </div>
    </div>
  );
}
