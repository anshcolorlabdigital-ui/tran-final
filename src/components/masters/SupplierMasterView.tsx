import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db } from '../../db/db';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Supplier } from '../../types';
import { Search, Plus, Printer, Keyboard, Upload, Trash2, QrCode } from 'lucide-react';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { uploadQrToVercelBlob } from '../../utils/blobUpload';

export const SupplierMasterView: React.FC = () => {
  const { refreshKey, showToast, showAlert, openSupplierLedger } = useApp();
  const { hasPermission } = useAuth();

  const suppliers = useMemo(() => db.getSuppliers(), [refreshKey]);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [isJustSaved, setIsJustSaved] = useState(false);
  const [isTouched, setIsTouched] = useState(false);

  // Form Fields matching Customer Screenshot supplier.jpg
  const [firmName, setFirmName] = useState('');
  const [gstNo, setGstNo] = useState('');
  const [propName, setPropName] = useState('');
  const [propPhone, setPropPhone] = useState('');
  const [contactPerson1, setContactPerson1] = useState('');
  const [mobile1, setMobile1] = useState('');
  const [contactPerson2, setContactPerson2] = useState('');
  const [mobile2, setMobile2] = useState('');
  const [address, setAddress] = useState('');
  const [block, setBlock] = useState('');
  const [distt, setDistt] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [mailId, setMailId] = useState('');
  const [whatsappNo, setWhatsappNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [isDefaultQr, setIsDefaultQr] = useState(false);
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const [openingBalance, setOpeningBalance] = useState<string>('0');
  const [openingBalanceDate, setOpeningBalanceDate] = useState<string>('2026-04-01');

  const [search, setSearch] = useState('');
  const [deleteDialog, setDeleteDialog] = useState<{ isOpen: boolean; id: string; name: string }>({
    isOpen: false,
    id: '',
    name: ''
  });

  const [isViewOnly, setIsViewOnly] = useState(false);
  const [isEditPromptOpen, setIsEditPromptOpen] = useState(false);

  const firmNameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      firmNameInputRef.current?.focus();
      firmNameInputRef.current?.select();
    }, 60);
    return () => clearTimeout(timer);
  }, [selectedSupplierId]);

  // When selected supplier changes, populate fields
  const loadSupplierIntoForm = (supplier: Supplier, viewOnly: boolean = false) => {
    setSelectedSupplierId(supplier.id);
    setIsJustSaved(false);
    setIsTouched(false);
    setIsViewOnly(viewOnly);
    setFirmName(supplier.name);
    setGstNo(supplier.gstin || '');
    setPropName(supplier.propName || '');
    setPropPhone(supplier.propPhone || '');
    setContactPerson1(supplier.contactPerson1 || '');
    setMobile1(supplier.phone || '');
    setContactPerson2(supplier.contactPerson2 || '');
    setMobile2(supplier.phone2 || '');
    setAddress(supplier.address || '');
    setBlock(supplier.block || '');
    setDistt(supplier.distt || '');
    setCity(supplier.city || '');
    setState(supplier.state || '');
    setMailId(supplier.email || '');
    setWhatsappNo(supplier.whatsappNo || supplier.propPhone || '');
    setBankName(supplier.bankName || '');
    setBankAccountNo(supplier.bankAccountNo || '');
    setIfscCode(supplier.ifscCode || '');
    setUpiId(supplier.upiId || '');
    setQrCodeUrl(supplier.qrCodeUrl || '');
    setIsDefaultQr(Boolean(supplier.isDefaultQr));
    setOpeningBalance(supplier.openingBalance !== undefined ? String(supplier.openingBalance) : '0');
    setOpeningBalanceDate(supplier.openingBalanceDate || (supplier.createdAt ? supplier.createdAt.split('T')[0] : '2026-04-01'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateNew = () => {
    setSelectedSupplierId(null);
    setIsJustSaved(false);
    setIsTouched(false);
    setIsViewOnly(false);
    setFirmName('');
    setGstNo('');
    setPropName('');
    setPropPhone('');
    setContactPerson1('');
    setMobile1('');
    setContactPerson2('');
    setMobile2('');
    setAddress('');
    setBlock('');
    setDistt('');
    setCity('');
    setState('');
    setMailId('');
    setWhatsappNo('');
    setBankName('');
    setBankAccountNo('');
    setIfscCode('');
    setUpiId('');
    setQrCodeUrl('');
    setIsDefaultQr(false);
    setOpeningBalance('0');
    setOpeningBalanceDate('2026-04-01');
  };

  const handleQrFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingQr(true);
    setIsTouched(true);
    try {
      const url = await uploadQrToVercelBlob(file);
      setQrCodeUrl(url);
      showToast('QR Code image uploaded to Vercel Blob!', 'success');
    } catch (err: any) {
      showAlert(err?.message || 'Failed to upload QR code image to Vercel Blob.', 'Upload Error', 'error');
    } finally {
      setIsUploadingQr(false);
      e.target.value = '';
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firmName.trim()) {
      showAlert('Firm Name is required', 'Validation Error', 'error');
      return;
    }

    const existingSupplier = selectedSupplierId ? db.getSupplierById(selectedSupplierId) : undefined;
    const supplierRecord: Supplier = {
      id: selectedSupplierId || `sup-${Date.now()}`,
      name: firmName.trim().toUpperCase(),
      propName: propName.trim(),
      propPhone: propPhone.trim(),
      gstin: gstNo.trim().toUpperCase(),
      address: address.trim(),
      block: block.trim(),
      distt: distt.trim(),
      city: city.trim(),
      state: state.trim(),
      phone: mobile1.trim(),
      whatsappNo: whatsappNo.trim(),
      phone2: mobile2.trim(),
      contactPerson1: contactPerson1.trim(),
      contactPerson2: contactPerson2.trim(),
      email: mailId.trim(),
      bankName: bankName.trim(),
      bankAccountNo: bankAccountNo.trim(),
      ifscCode: ifscCode.trim().toUpperCase(),
      upiId: upiId.trim(),
      qrCodeUrl: qrCodeUrl.trim(),
      isDefaultQr: isDefaultQr,
      openingBalance: openingBalance !== '' ? Number(openingBalance) : 0,
      openingBalanceDate: openingBalanceDate || '2026-04-01',
      isActive: true,
      createdAt: existingSupplier?.createdAt || new Date().toISOString()
    };

    db.saveSupplier(supplierRecord);
    setSelectedSupplierId(supplierRecord.id);

    if (selectedSupplierId) {
      setIsJustSaved(true);
      setIsTouched(false);
      showToast(`Supplier "${supplierRecord.name}" updated successfully!`, 'success');
    } else {
      setIsJustSaved(false);
      setIsTouched(false);
      showToast(`Supplier "${supplierRecord.name}" created successfully!`, 'success');
      handleCreateNew();
    }
  };

  const handleDelete = () => {
    if (!selectedSupplierId) {
      showToast('Please select a supplier to delete', 'error');
      return;
    }
    if (!hasPermission('MANAGE_MASTERS')) {
      showToast('You do not have permission to delete suppliers', 'error');
      return;
    }
    setDeleteDialog({ isOpen: true, id: selectedSupplierId, name: firmName });
  };

  const confirmDelete = () => {
    if (deleteDialog.id) {
      db.deleteSupplier(deleteDialog.id);
      showToast(`Supplier "${deleteDialog.name}" deleted.`, 'info');
      setDeleteDialog({ isOpen: false, id: '', name: '' });
      handleCreateNew();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Keyboard Shortcuts (Ctrl+S to save, Alt+N for new, Alt+P to print)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave({ preventDefault: () => {} } as any);
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNew();
      } else if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePrint();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSupplierId, firmName, gstNo, propName, propPhone, mobile1, mobile2, contactPerson1, contactPerson2, address, block, distt, city, state, mailId, isViewOnly]);

  const filteredSuppliers = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return suppliers;
    return suppliers.filter(
      s =>
        s.name.toLowerCase().includes(q) ||
        (s.phone && s.phone.includes(q)) ||
        (s.gstin && s.gstin.toLowerCase().includes(q)) ||
        (s.city && s.city.toLowerCase().includes(q))
    );
  }, [suppliers, search]);

  const isEditing = Boolean(selectedSupplierId);
  const isCreating = Boolean(!isEditing && !isJustSaved && (isTouched || firmName.trim() !== ''));

  const cardStateClass = isJustSaved
    ? 'is-saved-yellow'
    : isEditing
    ? 'is-editing-pink'
    : isCreating
    ? 'is-creating-green'
    : 'is-initial-blue';

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Enter') {
      const target = e.target as HTMLElement;
      if (target.tagName !== 'BUTTON' && target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        const form = e.currentTarget;
        const focusable = Array.from(
          form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement | HTMLTextAreaElement>(
            'input:not([disabled]):not([type="hidden"]):not([type="checkbox"]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]'
          )
        );
        const index = focusable.indexOf(target as any);
        if (index > -1 && index < focusable.length - 1) {
          focusable[index + 1]?.focus();
          if ('select' in focusable[index + 1]) {
            (focusable[index + 1] as HTMLInputElement).select?.();
          }
        }
      }
    }
  };

  return (
    <div className="content-panel-grey">
      {/* Top Header Strip matching supplier.jpg */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="pill-header-lavender" style={{ fontSize: '1.25rem', padding: '8px 36px', minWidth: '160px', textAlign: 'center' }}>
            Supplier
          </div>
          {isViewOnly ? (
            <span className="active-mode-indicator is-saved" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #F59E0B' }}>
              🔒 Viewing Supplier ({firmName || 'Selected Supplier'}) — Read-Only
            </span>
          ) : isJustSaved ? (
            <span className="active-mode-indicator is-saved">
              ● Saved / Updated Just Now ({firmName})
            </span>
          ) : isEditing ? (
            <span className="active-mode-indicator is-editing">
              ● Editing Supplier ({firmName || 'Saved Supplier'})
            </span>
          ) : isCreating ? (
            <span className="active-mode-indicator is-creating">
              ● Creating New Supplier
            </span>
          ) : (
            <span className="active-mode-indicator is-initial">
              ● Ready for New Supplier
            </span>
          )}
        </div>

        {/* Shortcuts indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: '#4B5563', background: '#FFFFFF', padding: '5px 12px', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
          <span><b>Ctrl+S:</b> Save Supplier</span>
          <span style={{ color: '#D1D5DB' }}>|</span>
          <span><b>Alt+N:</b> New Supplier</span>
          <span style={{ color: '#D1D5DB' }}>|</span>
          <span><b>Alt+P:</b> Print</span>
        </div>
      </div>

      {/* Main Form Container: Light Blue on Initial, Light Green on Creating, Light Pink on Editing */}
      <div
        className={`dynamic-entry-card ${cardStateClass}`}
        style={{
          padding: '32px',
          maxWidth: '850px',
          margin: '0 auto'
        }}
      >
        {isViewOnly && (
          <div
            onClick={() => setIsEditPromptOpen(true)}
            style={{
              marginBottom: '18px',
              padding: '10px 16px',
              background: '#FEF3C7',
              border: '1.5px solid #F59E0B',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer'
            }}
          >
            <span style={{ fontWeight: 800, color: '#92400E', fontSize: '0.88rem' }}>
              🔒 View-Only Mode: Supplier record is locked against accidental edits. Click anywhere or press button to edit.
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditPromptOpen(true);
              }}
              style={{
                background: '#D97706',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '6px',
                padding: '5px 14px',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer'
              }}
            >
              Unlock / Edit
            </button>
          </div>
        )}

        <form
          onSubmit={handleSave}
          onKeyDown={handleFormKeyDown}
          onClickCapture={isViewOnly ? (e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsEditPromptOpen(true);
          } : undefined}
          style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 260px', gap: '24px', alignItems: 'start' }}>
            {/* LEFT COLUMN: Supplier Details + Bank + UPI + QR Upload */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Firm Name :</label>
                <input
                  ref={firmNameInputRef}
                  type="text"
                  className="input-text-clean"
                  value={firmName}
                  onChange={e => { setIsTouched(true); setFirmName(e.target.value); }}
                  placeholder="e.g. KONARK RAW MATERIALS"
                  required
                  style={{ fontWeight: 800 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Gst. No :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={gstNo}
                  onChange={e => { setIsTouched(true); setGstNo(e.target.value); }}
                  placeholder="e.g. 07AAACK9988K1Z9"
                  style={{ fontFamily: 'monospace' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Prop. Name :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={propName}
                  onChange={e => { setIsTouched(true); setPropName(e.target.value); }}
                  placeholder="e.g. Rajesh Agarwal"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Whatsapp No :</label>
                <input
                  type="tel"
                  className="input-text-clean"
                  value={whatsappNo}
                  onChange={e => { setIsTouched(true); setWhatsappNo(e.target.value); }}
                  placeholder="e.g. WhatsApp number"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Mobile No :</label>
                <input
                  type="tel"
                  className="input-text-clean"
                  value={mobile1}
                  onChange={e => { setIsTouched(true); setMobile1(e.target.value); }}
                  placeholder="e.g. Primary mobile number"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'start', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem', paddingTop: '6px' }}>Address :</label>
                <textarea
                  className="input-text-clean"
                  rows={2}
                  value={address}
                  onChange={e => { setIsTouched(true); setAddress(e.target.value); }}
                  placeholder="e.g. Industrial Area Phase-2"
                  style={{ resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr auto 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>City :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={city}
                  onChange={e => { setIsTouched(true); setCity(e.target.value); }}
                  placeholder="e.g. Delhi"
                />
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>State :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={state}
                  onChange={e => { setIsTouched(true); setState(e.target.value); }}
                  placeholder="e.g. Delhi NCR"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Bank Name :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={bankName}
                  onChange={e => { setIsTouched(true); setBankName(e.target.value); }}
                  placeholder="e.g. HDFC Bank"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Bank Ac No :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={bankAccountNo}
                  onChange={e => { setIsTouched(true); setBankAccountNo(e.target.value); }}
                  placeholder="e.g. 50200012345678"
                  style={{ fontFamily: 'monospace' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Ifsc Code :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={ifscCode}
                  onChange={e => { setIsTouched(true); setIfscCode(e.target.value); }}
                  placeholder="e.g. HDFC0001234"
                  style={{ fontFamily: 'monospace', textTransform: 'uppercase' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>UPI ID :</label>
                <input
                  type="text"
                  className="input-text-clean"
                  value={upiId}
                  onChange={e => { setIsTouched(true); setUpiId(e.target.value); }}
                  placeholder="e.g. supplier@ybl"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Upload QR File :</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: isUploadingQr ? '#E5E7EB' : '#F3F4F6',
                      border: '1.5px solid #000000',
                      borderRadius: '6px',
                      padding: '5px 12px',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: isUploadingQr ? 'wait' : 'pointer'
                    }}
                  >
                    <Upload size={14} />
                    <span>{isUploadingQr ? 'Uploading...' : qrCodeUrl ? 'Change QR Image' : 'Choose QR Image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleQrFileUpload}
                      disabled={isUploadingQr}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {qrCodeUrl && (
                    <button
                      type="button"
                      onClick={() => { setIsTouched(true); setQrCodeUrl(''); }}
                      style={{
                        background: '#FEE2E2',
                        color: '#DC2626',
                        border: '1px solid #FCA5A5',
                        borderRadius: '6px',
                        padding: '4px 8px',
                        fontWeight: 800,
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '135px 1fr', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontWeight: 800, fontSize: '0.88rem' }}>Set Default QR/UPI :</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 800, fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={isDefaultQr}
                    onChange={e => { setIsTouched(true); setIsDefaultQr(e.target.checked); }}
                    style={{ width: '18px', height: '18px', accentColor: '#002B99' }}
                  />
                  <span style={{ color: isDefaultQr ? '#15803D' : '#4B5563' }}>
                    {isDefaultQr ? 'Default QR/UPI Active (Used when supplier has no QR)' : 'Make this the Default QR/UPI for Sales'}
                  </span>
                </label>
              </div>
            </div>

            {/* RIGHT COLUMN: Opening Balance + QR Code Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ background: '#F8FAFC', border: '1.5px solid #CBD5E1', borderRadius: '10px', padding: '12px' }}>
                <div style={{ fontWeight: 900, fontSize: '0.88rem', color: '#1E293B', marginBottom: '2px' }}>
                  Opening Balance / Previous Dues
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, marginBottom: '10px' }}>
                  Initial payable balance brought forward from past accounts
                </div>

                <label style={{ display: 'block', fontWeight: 800, fontSize: '0.78rem', color: '#475569', marginBottom: '3px' }}>
                  Opening Balance (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  className="input-text-clean"
                  value={openingBalance}
                  onChange={e => { setIsTouched(true); setOpeningBalance(e.target.value); }}
                  placeholder="0"
                  style={{ fontWeight: 900, fontSize: '1.05rem', color: '#002B99', textAlign: 'right', marginBottom: '10px' }}
                />

                <label style={{ display: 'block', fontWeight: 800, fontSize: '0.78rem', color: '#475569', marginBottom: '3px' }}>
                  As-On / Effective Date
                </label>
                <input
                  type="date"
                  className="input-text-clean"
                  value={openingBalanceDate}
                  onChange={e => { setIsTouched(true); setOpeningBalanceDate(e.target.value); }}
                  style={{ fontWeight: 800, fontSize: '0.88rem' }}
                />
              </div>

              {/* QR Code Preview Box */}
              <div
                style={{
                  background: '#FFFFFF',
                  border: '2px solid #000000',
                  borderRadius: '10px',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '210px',
                  textAlign: 'center'
                }}
              >
                {qrCodeUrl ? (
                  <>
                    <img
                      src={qrCodeUrl}
                      alt="Supplier Payment QR Code"
                      style={{ width: '175px', height: '175px', objectFit: 'contain', borderRadius: '6px' }}
                    />
                    {upiId && (
                      <div style={{ marginTop: '6px', fontSize: '0.78rem', fontWeight: 800, color: '#002B99' }}>
                        {upiId}
                      </div>
                    )}
                    {isDefaultQr && (
                      <span style={{ marginTop: '4px', fontSize: '0.72rem', fontWeight: 900, background: '#DCFCE7', color: '#166534', padding: '2px 8px', borderRadius: '10px' }}>
                        ★ DEFAULT QR
                      </span>
                    )}
                  </>
                ) : (
                  <div style={{ color: '#9CA3AF', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                    <QrCode size={56} strokeWidth={1.5} />
                    <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                      {isUploadingQr ? 'Uploading QR...' : 'No QR Code Uploaded'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Customer Action Buttons: Del, Large Save, Print */}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '20px', flexWrap: 'wrap', marginTop: '12px' }}>
            <button
              type="button"
              className="btn-customer-action-pill"
              onClick={handleDelete}
              disabled={!isEditing}
              style={{ opacity: isEditing ? 1 : 0.5, cursor: isEditing ? 'pointer' : 'not-allowed' }}
            >
              Del
            </button>

            <button
              type="submit"
              className="btn-customer-save"
              style={{ padding: '10px 48px', fontSize: '1.2rem', minWidth: '160px' }}
            >
              Save
            </button>

            <button
              type="button"
              className="btn-customer-action-pill"
              onClick={handlePrint}
            >
              Print
            </button>
          </div>
        </form>
      </div>

      {/* Supplier Directory Register in the Downside (Always Visible) */}
      <div id="supplier-directory-register" style={{ marginTop: '28px', background: '#FFFFFF', border: '2px solid #000000', borderRadius: '12px', padding: '20px', maxWidth: '850px', margin: '28px auto 0', boxShadow: '0 2px 4px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h4 style={{ fontWeight: 900, fontSize: '1.1rem', margin: 0 }}>Supplier Directory (Register)</h4>
            <span style={{ fontSize: '0.8rem', background: '#E0E7FF', color: '#3730A3', padding: '2px 10px', borderRadius: '12px', fontWeight: 800 }}>
              {filteredSuppliers.length} {filteredSuppliers.length === 1 ? 'Supplier' : 'Suppliers'}
            </span>
          </div>
          <div style={{ position: 'relative', width: '280px' }}>
            <Search size={14} color="#6B7280" style={{ position: 'absolute', left: '10px', top: '10px' }} />
            <input
              type="text"
              placeholder="Search suppliers..."
              className="input-text-clean"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ paddingLeft: '32px', fontSize: '0.85rem' }}
            />
          </div>
        </div>

        <div className="custom-table-container table-responsive-wrapper">
          <table className="custom-table">
            <thead>
              <tr>
                <th>Firm Name</th>
                <th>Prop. Name</th>
                <th>Mobile</th>
                <th>CITY / State</th>
                <th>GST No.</th>
                <th style={{ textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: '#9CA3AF', fontWeight: 600 }}>
                    No suppliers found matching "{search}".
                  </td>
                </tr>
              ) : (
                filteredSuppliers.map(s => (
                  <tr
                    key={s.id}
                    title="Single-click to view, double-click to edit directly"
                    style={{
                      backgroundColor: selectedSupplierId === s.id ? '#EFF6FF' : 'transparent',
                      cursor: 'pointer'
                    }}
                    onClick={() => loadSupplierIntoForm(s, true)}
                    onDoubleClick={() => loadSupplierIntoForm(s, false)}
                  >
                    <td style={{ fontWeight: 800 }}>{s.name}</td>
                    <td>{s.propName || '-'}</td>
                    <td>{s.phone || '-'}</td>
                    <td>{[s.city, s.state].filter(Boolean).join(', ') || '-'}</td>
                    <td style={{ fontFamily: 'monospace' }}>{s.gstin || '-'}</td>
                    <td style={{ textAlign: 'center', display: 'flex', gap: '6px', justifyContent: 'center' }}>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          openSupplierLedger(s.id);
                        }}
                        style={{
                          background: '#EFF6FF',
                          color: '#1D4ED8',
                          border: '1px solid #BFDBFE',
                          borderRadius: '12px',
                          padding: '3px 10px',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          cursor: 'pointer'
                        }}
                        title="View complete ledger statement"
                      >
                        Ledger
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          loadSupplierIntoForm(s, false);
                        }}
                        style={{
                          background: selectedSupplierId === s.id && !isViewOnly ? '#BFDBFE' : '#E2D2F8',
                          color: selectedSupplierId === s.id && !isViewOnly ? '#1E40AF' : '#EA3943',
                          border: '1px solid #C4B5FD',
                          borderRadius: '12px',
                          padding: '3px 12px',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          cursor: 'pointer'
                        }}
                      >
                        {selectedSupplierId === s.id && !isViewOnly ? 'Editing' : selectedSupplierId === s.id ? 'Viewing' : 'Edit'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Mode Prompt Confirmation */}
      <ConfirmDialog
        isOpen={isEditPromptOpen}
        onClose={() => setIsEditPromptOpen(false)}
        onConfirm={() => {
          setIsViewOnly(false);
          setIsEditPromptOpen(false);
          showToast('Edit mode enabled', 'info');
        }}
        title="Enable Edit Mode?"
        message="Would you like to edit this supplier record?"
        confirmText="Yes, Edit"
        cancelText="No, Keep View Only"
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        onClose={() => setDeleteDialog({ isOpen: false, id: '', name: '' })}
        onConfirm={confirmDelete}
        title="Delete Supplier"
        message={`Are you sure you want to delete supplier "${deleteDialog.name}"?`}
      />
    </div>
  );
};
