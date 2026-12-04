import React, { useState, useEffect, useRef } from 'react';
import { Modal } from '../common/Modal';
import { db } from '../../db/db';
import { useApp } from '../../context/AppContext';
import { Item, Supplier, SupplierOrder, OrderItem } from '../../types';
import { StockEngine } from '../../db/stockEngine';
import { getTodayDateString } from '../../utils/dateUtils';
import { ItemSearchSelect, ItemSearchSelectHandle } from '../common/ItemSearchSelect';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import { Plus, Trash2, Keyboard } from 'lucide-react';

interface CreateOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOrderCreated?: (order: SupplierOrder) => void;
}

interface DraftOrderItem {
  id: string;
  sno: string;
  itemId: string;
  itemName: string;
  qty: number;
  supplierId: string;
  supplierName: string;
}

export const CreateOrderModal: React.FC<CreateOrderModalProps> = ({
  isOpen,
  onClose,
  onOrderCreated
}) => {
  const { showToast, openQuickModal, refreshKey } = useApp();
  const [itemsList, setItemsList] = useState<Item[]>([]);
  const [suppliersList, setSuppliersList] = useState<Supplier[]>([]);

  const [orderDate, setOrderDate] = useState<string>(getTodayDateString());
  const [supplierId, setSupplierId] = useState<string>('');

  // Line item input state
  const [currentItemId, setCurrentItemId] = useState<string>('');
  const [currentQty, setCurrentQty] = useState<string>('1');

  // Draft items in current order
  const [draftItems, setDraftItems] = useState<DraftOrderItem[]>([]);

  const supplierOptions = React.useMemo<SearchableSelectOption[]>(() => {
    return suppliersList.map(s => ({
      id: s.id,
      label: s.name,
      subLabel: `${s.city || ''} ${s.phone || ''}`.trim()
    }));
  }, [suppliersList]);

  const itemSearchRef = useRef<ItemSearchSelectHandle>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const items = db.getItems().filter(i => i.isActive !== false);
      const suppliers = db.getSuppliers().filter(s => s.isActive !== false);
      setItemsList(items);
      setSuppliersList(suppliers);
      // Default supplier is nothing (blank) so user or item auto-detection selects it
      setSupplierId('');
      setTimeout(() => {
        itemSearchRef.current?.focus();
      }, 50);
    }
  }, [isOpen, refreshKey]);

  // Global Ctrl+S inside open modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveOrder();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, supplierId, draftItems, orderDate]);

  if (!isOpen) return null;

  // Add Item to Order list
  const handleAddItemToDraft = () => {
    if (!currentItemId) {
      showToast('Please select an item', 'error');
      itemSearchRef.current?.focus();
      return;
    }
    const qty = Number(currentQty);
    if (!qty || qty <= 0) {
      showToast('Quantity must be greater than 0', 'error');
      qtyInputRef.current?.focus();
      return;
    }

    const item = itemsList.find(i => i.id === currentItemId);
    if (!item) return;

    // Auto-detect item's linked supplier; fallback to top selected supplier
    const resolvedSupId = item.supplierId || supplierId || '';
    const resolvedSup = suppliersList.find(s => s.id === resolvedSupId);
    const resolvedSupName = resolvedSup?.name || item.supplierName || 'Unassigned Supplier';

    setDraftItems(prev => [
      ...prev,
      {
        id: `draft-${Date.now()}-${Math.random()}`,
        sno: item.sno || '',
        itemId: item.id,
        itemName: item.name,
        qty,
        supplierId: resolvedSupId,
        supplierName: resolvedSupName
      }
    ]);

    // Reset input fields & focus back to item search without popup
    setCurrentItemId('');
    setCurrentQty('1');
    setTimeout(() => {
      itemSearchRef.current?.focus();
    }, 40);
  };

  const handleRemoveDraftItem = (id: string) => {
    setDraftItems(prev => prev.filter(i => i.id !== id));
  };

  const handleSaveOrder = () => {
    if (draftItems.length === 0) {
      showToast('Please add at least one item to the order', 'error');
      return;
    }

    // Check if any item is missing a supplier and no fallback supplier is selected
    const unresolvedItems = draftItems.filter(d => !d.supplierId && !supplierId);
    if (unresolvedItems.length > 0) {
      showToast(`Please select a supplier for unassigned item "${unresolvedItems[0].itemName}"`, 'error');
      return;
    }

    // Group draftItems by supplierId so each supplier gets its own distinct order
    const groupedBySupplier = new Map<string, { supplierName: string; items: DraftOrderItem[] }>();
    draftItems.forEach(d => {
      const effectiveSupId = d.supplierId || supplierId;
      const effectiveSup = suppliersList.find(s => s.id === effectiveSupId);
      const effectiveSupName = effectiveSup?.name || d.supplierName || 'Supplier';
      if (!groupedBySupplier.has(effectiveSupId)) {
        groupedBySupplier.set(effectiveSupId, { supplierName: effectiveSupName, items: [] });
      }
      groupedBySupplier.get(effectiveSupId)!.items.push(d);
    });

    const createdOrders: SupplierOrder[] = [];
    let idxCounter = 0;

    groupedBySupplier.forEach((group, supId) => {
      const orderNumber = StockEngine.getNextBillNumber('ORDER');
      const orderItems: OrderItem[] = group.items.map(d => ({
        id: `ord-item-${Date.now()}-${Math.random()}`,
        sno: d.sno,
        itemId: d.itemId,
        itemName: d.itemName,
        orderedQty: d.qty,
        receivedQty: 0,
        supplierId: supId,
        supplierName: group.supplierName,
        orderDate,
        status: 'ORDERED'
      }));

      const newOrder: SupplierOrder = {
        id: `ord-${Date.now()}-${idxCounter++}`,
        orderNumber,
        orderDate,
        supplierId: supId,
        supplierName: group.supplierName,
        status: 'ORDERED',
        items: orderItems,
        createdAt: new Date().toISOString()
      };

      // Save order: Note that creating order does NOT increase stock!
      db.saveOrder(newOrder);
      createdOrders.push(newOrder);
    });

    if (createdOrders.length === 1) {
      showToast(`Order ${createdOrders[0].orderNumber} placed with ${createdOrders[0].supplierName}!`, 'success');
    } else {
      showToast(`${createdOrders.length} supplier-wise orders created (${createdOrders.map(o => `${o.supplierName}: ${o.orderNumber}`).join(', ')})!`, 'success');
    }

    if (onOrderCreated && createdOrders.length > 0) {
      onOrderCreated(createdOrders[0]);
    }

    setDraftItems([]);
    setSupplierId('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create New Supplier Order" maxWidth="850px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Top order info */}
        <div className="form-grid-2col">
          <div>
            <label style={{ display: 'block', fontWeight: 700, fontSize: '0.85rem', marginBottom: '4px' }}>
              Order Date
            </label>
            <input
              type="date"
              className="input-text-clean"
              value={orderDate}
              onChange={e => setOrderDate(e.target.value)}
              required
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 700, fontSize: '0.85rem', marginBottom: '4px' }}>
              Supplier *
            </label>
            <SearchableSelect
              options={supplierOptions}
              value={supplierId}
              onChange={val => setSupplierId(val)}
              placeholder="Type supplier name or phone..."
              onQuickAdd={() => openQuickModal('SUPPLIER', (newId) => setSupplierId(newId))}
              quickAddTitle="Quick Add Supplier"
            />
          </div>
        </div>

        {/* Item Entry Strip */}
        <div
          style={{
            background: '#F3F4F6',
            border: '1px solid #D1D5DB',
            borderRadius: '8px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
            <div style={{ fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#374151' }}>
              Add Item to Order
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', color: '#6B7280', fontWeight: 700 }}>
              <Keyboard size={12} />
              <span><kbd style={{ background: '#FFFFFF', padding: '1px 4px', border: '1px solid #9CA3AF', borderRadius: '3px' }}>Enter</kbd> Add Item</span>
            </div>
          </div>

          <div className="order-row-grid">
            {/* Item Autocomplete Search */}
            <div>
              <label style={{ display: 'block', fontWeight: 700, fontSize: '0.75rem', marginBottom: '2px' }}>
                Item Name
              </label>
              <ItemSearchSelect
                ref={itemSearchRef}
                items={itemsList}
                selectedItemId={currentItemId}
                onSelect={(id) => {
                  setCurrentItemId(id);
                  setTimeout(() => {
                    qtyInputRef.current?.focus();
                    qtyInputRef.current?.select();
                  }, 40);
                }}
                onQuickAdd={() => openQuickModal('ITEM', (newId) => setCurrentItemId(newId))}
                placeholder="Search item to order..."
              />
            </div>

            {/* Qty Input */}
            <div>
              <label style={{ display: 'block', fontWeight: 700, fontSize: '0.75rem', marginBottom: '2px', color: '#EA3943' }}>
                Qty *
              </label>
              <input
                ref={qtyInputRef}
                type="number"
                min="1"
                className="input-text-clean"
                value={currentQty}
                onChange={e => setCurrentQty(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddItemToDraft();
                  }
                }}
                style={{ fontWeight: 800, color: '#EA3943', height: '38px' }}
              />
            </div>

            {/* Add Button */}
            <div className="add-btn-col">
              <button
                type="button"
                onClick={handleAddItemToDraft}
                className="btn-lime-action"
                style={{ width: '100%', height: '38px', padding: '7px 14px' }}
              >
                <Plus size={16} />
                Add
              </button>
            </div>
          </div>
        </div>

        {/* Draft Items Table */}
        <div className="table-responsive-wrapper">
          <div className="custom-table-container" style={{ minWidth: '400px' }}>
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Item Name</th>
                  <th>Auto-Detected Supplier</th>
                  <th style={{ width: '100px', textAlign: 'right' }}>Qty</th>
                  <th style={{ width: '60px', textAlign: 'center' }}>Del</th>
                </tr>
              </thead>
              <tbody>
                {draftItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: '#9CA3AF', padding: '16px' }}>
                      No items added yet. Select an item above — supplier will be auto-detected.
                    </td>
                  </tr>
                ) : (
                  draftItems.map((d) => (
                    <tr key={d.id}>
                      <td style={{ fontWeight: 700 }}>{d.itemName}</td>
                      <td>
                        <span
                          style={{
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '10px',
                            background: d.supplierId ? '#DBEAFE' : '#FEF3C7',
                            color: d.supplierId ? '#1E40AF' : '#92400E'
                          }}
                        >
                          {d.supplierName}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#EA3943' }}>{d.qty}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftItem(d.id)}
                          style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#EA3943' }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: '20px',
              border: '1px solid #9CA3AF',
              background: '#F3F4F6',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveOrder}
            className="btn-red-action"
            disabled={draftItems.length === 0}
            title="Place Supplier Order (Ctrl+S)"
          >
            Place Supplier Order (Ctrl+S)
          </button>
        </div>
      </div>
    </Modal>
  );
};
