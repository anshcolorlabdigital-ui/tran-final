import React, { useState, useMemo, useEffect, useRef } from 'react';
import { db } from '../../db/db';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Item, Supplier } from '../../types';
import { StockEngine } from '../../db/stockEngine';
import { Search, FileSpreadsheet, ChevronLeft, ChevronRight, X, ChevronDown } from 'lucide-react';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ExcelImportModal } from '../common/ExcelImportModal';
import { calculateItemUnitBreakdown, round2 } from '../../utils/calculations';
import { matchesSearchTokens } from '../../utils/blobUpload';

export const ItemMasterView: React.FC = () => {
  const { refreshKey, showToast, showAlert, openItemLedger, pendingEditItemId, setPendingEditItemId } = useApp();
  const { hasPermission } = useAuth();

  const items = useMemo(() => db.getItems(), [refreshKey]);
  // Sort suppliers alphabetically A-Z matching Hindi note: "Supplier Alfaber areng karna hai"
  const suppliers = useMemo(() => {
    return db
      .getSuppliers()
      .filter(s => s.isActive !== false)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [refreshKey]);

  // Unique categories for suggestion dropdown
  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    items.forEach(i => {
      if (i.category && i.category.trim()) set.add(i.category.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const stockSummaries = useMemo(() => StockEngine.getAllItemsStockSummary(), [refreshKey]);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isTouched, setIsTouched] = useState(false);
  const [isJustSaved, setIsJustSaved] = useState(false);
  const [hasSecondaryUnit, setHasSecondaryUnit] = useState(false);

  // Form Fields
  const [sno, setSno] = useState('');
  const [name, setName] = useState('');
  const [hsn, setHsn] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [supplierId, setSupplierId] = useState('');

  // Table filters and pagination matching user specification
  const [showCategoryWise, setShowCategoryWise] = useState(false);
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [filterItem, setFilterItem] = useState('ALL');
  const [pageSize, setPageSize] = useState<number | 'ALL'>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Search inputs for bottom filters
  const [categorySearchText, setCategorySearchText] = useState('');
  const [isCategorySearchOpen, setIsCategorySearchOpen] = useState(false);
  const [itemFilterSearchText, setItemFilterSearchText] = useState('');
  const [isItemFilterOpen, setIsItemFilterOpen] = useState(false);

  const categoryFilterRef = useRef<HTMLDivElement>(null);
  const itemFilterRef = useRef<HTMLDivElement>(null);

  const [isNameDropdownOpen, setIsNameDropdownOpen] = useState(false);
  const nameDropdownRef = useRef<HTMLDivElement>(null);
  const itemNameInputRef = useRef<HTMLInputElement>(null);

  // Available items for bottom filter strictly constrained by selected category
  const availableItemsForFilter = useMemo(() => {
    if (filterCategory === 'ALL') return items;
    return items.filter(it => it.category && it.category.toLowerCase() === filterCategory.toLowerCase());
  }, [items, filterCategory]);

  // Suggestions for bottom category filter
  const filteredCategorySuggestions = useMemo(() => {
    const q = categorySearchText.toLowerCase().trim();
    if (!q) return existingCategories;
    return existingCategories.filter(c => c.toLowerCase().includes(q));
  }, [existingCategories, categorySearchText]);

  // Suggestions for bottom item filter
  const filteredItemFilterSuggestions = useMemo(() => {
    const q = itemFilterSearchText.trim();
    if (!q) return availableItemsForFilter;
    return availableItemsForFilter.filter(it => matchesSearchTokens(`${it.name} ${it.sno || ''} ${it.category || ''}`, q));
  }, [availableItemsForFilter, itemFilterSearchText]);

  // Suggestions for Item Name dropdown (shows all matching items, supports numbers/spaces/*)
  const filteredItemSuggestions = useMemo(() => {
    const q = name.trim();
    if (!q) return items;
    return items.filter(it =>
      matchesSearchTokens(`${it.name} ${it.sno || ''} ${it.category || ''}`, q)
    );
  }, [items, name]);

  // Click outside to close Item Name and bottom filter dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (nameDropdownRef.current && !nameDropdownRef.current.contains(e.target as Node)) {
        setIsNameDropdownOpen(false);
      }
      if (categoryFilterRef.current && !categoryFilterRef.current.contains(e.target as Node)) {
        setIsCategorySearchOpen(false);
      }
      if (itemFilterRef.current && !itemFilterRef.current.contains(e.target as Node)) {
        setIsItemFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      itemNameInputRef.current?.focus();
      itemNameInputRef.current?.select();
    }, 60);
    return () => clearTimeout(timer);
  }, [selectedItemId]);
  const [isActive, setIsActive] = useState(true);
  const [disableRestockNotification, setDisableRestockNotification] = useState(true);

  // Unit A State (On Add New item, Unit A & B must be BLANK matching Hindi note)
  const [unitAName, setUnitAName] = useState('');
  const [unitABasicPrice, setUnitABasicPrice] = useState('0');
  const [unitAGstPercent, setUnitAGstPercent] = useState('0');
  const [unitATranPercent, setUnitATranPercent] = useState('0');
  const [unitAProfAm, setUnitAProfAm] = useState('0');
  const [unitAProfDeal, setUnitAProfDeal] = useState('0');
  const [unitAMisPercent, setUnitAMisPercent] = useState('0');
  const [unitARoundUpSale, setUnitARoundUpSale] = useState('0');
  const [unitARoundUpMrp, setUnitARoundUpMrp] = useState('0');
  const [unitASalePrice, setUnitASalePrice] = useState('0');
  const [unitAMrp, setUnitAMrp] = useState('0');
  const [unitAActive, setUnitAActive] = useState(true);

  // Unit B State
  const [unitBName, setUnitBName] = useState('');
  const [unitBConversion, setUnitBConversion] = useState('0');
  const [unitBBasicPrice, setUnitBBasicPrice] = useState('0');
  const [unitBGstPercent, setUnitBGstPercent] = useState('0');
  const [unitBTranPercent, setUnitBTranPercent] = useState('0');
  const [unitBProfAm, setUnitBProfAm] = useState('0');
  const [unitBProfDeal, setUnitBProfDeal] = useState('0');
  const [unitBMisPercent, setUnitBMisPercent] = useState('0');
  const [unitBRoundUpSale, setUnitBRoundUpSale] = useState('0');
  const [unitBRoundUpMrp, setUnitBRoundUpMrp] = useState('0');
  const [unitBSalePrice, setUnitBSalePrice] = useState('0');
  const [unitBMrp, setUnitBMrp] = useState('0');
  const [unitBActive, setUnitBActive] = useState(true);
  const [isUnitBProfCustomized, setIsUnitBProfCustomized] = useState(false);
  const [isUnitBBasicCustomized, setIsUnitBBasicCustomized] = useState(false);

  const [minStock, setMinStock] = useState('0');
  const [openingStock, setOpeningStock] = useState('0');
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [isEditPromptOpen, setIsEditPromptOpen] = useState(false);
  const [isSaveConfirmOpen, setIsSaveConfirmOpen] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);

  // Live Unit A Calculation
  const unitABreakdown = useMemo(() => {
    return calculateItemUnitBreakdown(
      Number(unitABasicPrice) || 0,
      Number(unitAGstPercent) || 0,
      Number(unitATranPercent) || 0,
      Number(unitAProfAm) || 0,
      Number(unitAMisPercent) || 0,
      Number(unitARoundUpSale) || 0,
      undefined,
      Number(unitAProfDeal) || 0,
      Number(unitARoundUpMrp) || 0
    );
  }, [unitABasicPrice, unitAGstPercent, unitATranPercent, unitAProfAm, unitAProfDeal, unitAMisPercent, unitARoundUpSale, unitARoundUpMrp]);

  // Live Unit B Calculation
  const unitBBreakdown = useMemo(() => {
    return calculateItemUnitBreakdown(
      Number(unitBBasicPrice) || 0,
      Number(unitBGstPercent) || 0,
      Number(unitBTranPercent) || 0,
      Number(unitBProfAm) || 0,
      Number(unitBMisPercent) || 0,
      Number(unitBRoundUpSale) || 0,
      undefined,
      Number(unitBProfDeal) || 0,
      Number(unitBRoundUpMrp) || 0
    );
  }, [unitBBasicPrice, unitBGstPercent, unitBTranPercent, unitBProfAm, unitBProfDeal, unitBMisPercent, unitBRoundUpSale, unitBRoundUpMrp]);

  // Sync sale price and mrp when inputs change
  useEffect(() => {
    if (isTouched) {
      setUnitASalePrice(String(unitABreakdown.salePrice));
      setUnitAMrp(String(unitABreakdown.mrp));
    }
  }, [unitABreakdown.salePrice, unitABreakdown.mrp, isTouched]);

  useEffect(() => {
    if (isTouched && hasSecondaryUnit) {
      setUnitBSalePrice(String(unitBBreakdown.salePrice));
      setUnitBMrp(String(unitBBreakdown.mrp));
    }
  }, [unitBBreakdown.salePrice, unitBBreakdown.mrp, isTouched, hasSecondaryUnit]);

  // Sync Unit A's percentages to Unit B automatically matching Hindi note:
  // "UNIT B ka gst% tran% mis% prof% prof%-M by defalt unit A copy ho jaye chainj karne par cheng ho jaye"
  const handleUnitAChange = (field: 'gst' | 'tran' | 'mis' | 'profDeal' | 'profAm', value: string) => {
    setIsTouched(true);
    if (field === 'gst') {
      setUnitAGstPercent(value);
      setUnitBGstPercent(value);
    } else if (field === 'tran') {
      setUnitATranPercent(value);
      setUnitBTranPercent(value);
    } else if (field === 'mis') {
      setUnitAMisPercent(value);
      setUnitBMisPercent(value);
    } else if (field === 'profDeal') {
      setUnitAProfDeal(value);
      if (!isUnitBProfCustomized) {
        setUnitBProfDeal(value);
      }
    } else if (field === 'profAm') {
      setUnitAProfAm(value);
      if (!isUnitBProfCustomized) {
        setUnitBProfAm(value);
      }
    }
  };

  // Auto-divide Unit A Basic Price by Unit B Conversion factor to compute Unit B Basic Price
  const handleUnitABasicPriceChange = (val: string) => {
    setIsTouched(true);
    setUnitABasicPrice(val);
    const aPrice = parseFloat(val) || 0;
    const conv = parseFloat(unitBConversion) || 1;
    if (conv > 0 && !isUnitBBasicCustomized) {
      const bPrice = round2(aPrice / conv);
      setUnitBBasicPrice(String(bPrice));
    }
  };

  const handleUnitBConversionChange = (convVal: string) => {
    setIsTouched(true);
    setUnitBConversion(convVal);
    const conv = parseFloat(convVal) || 1;
    const aPrice = parseFloat(unitABasicPrice) || 0;
    if (conv > 0 && !isUnitBBasicCustomized) {
      const bPrice = round2(aPrice / conv);
      setUnitBBasicPrice(String(bPrice));
    }
  };

  // Delete dialog
  const [deleteDialog, setDeleteDialog] = useState<{ isOpen: boolean; id: string; name: string }>({
    isOpen: false,
    id: '',
    name: ''
  });

  const loadItemIntoForm = (item: Item, viewOnly: boolean = false) => {
    setSelectedItemId(item.id);
    setIsTouched(false);
    setIsJustSaved(false);
    setIsViewOnly(viewOnly);
    setHasSecondaryUnit(Boolean(item.hasSecondaryUnit || (item.unitB && item.unitB.isActive !== false)));
    setSno(item.sno || '');
    setName(item.name);
    setHsn(item.hsn || '');
    setDescription(item.description || '');
    setCategory(item.category || '');
    setSupplierId(item.supplierId || '');
    setIsActive(item.isActive !== false);

    // Unit A
    if (item.unitA) {
      setUnitAName(item.unitA.unitName || '');
      setUnitABasicPrice(String(item.unitA.basicPrice ?? 0));
      setUnitAGstPercent(String(item.unitA.gstPercent ?? 0));
      setUnitATranPercent(String(item.unitA.tranPercent ?? 0));
      setUnitAProfAm(String(item.unitA.profPercentAm ?? item.profPercentAm ?? 0));
      setUnitAProfDeal(String(item.unitA.profPercentDeal ?? item.unitA.profPercent ?? item.profPercentDeal ?? 0));
      setUnitAMisPercent(String(item.unitA.misPercent ?? 0));
      setUnitARoundUpSale(String(item.unitA.roundUpSale ?? item.unitA.roundUp ?? item.roundUpSale ?? item.roundUp ?? 0));
      setUnitARoundUpMrp(String(item.unitA.roundUpMrp ?? item.roundUpMrp ?? 0));
      setUnitASalePrice(String(item.unitA.salePrice ?? item.saleRate ?? 0));
      setUnitAMrp(String(item.unitA.mrp ?? item.mrp ?? 0));
      setUnitAActive(item.unitA.isActive !== false);
    } else {
      setUnitAName(item.unit || '');
      setUnitABasicPrice(String(item.purchaseRate || 0));
      setUnitAGstPercent(String(item.gstPercent || 0));
      setUnitATranPercent('0');
      setUnitAProfAm(String(item.profPercentAm ?? 0));
      setUnitAProfDeal(String(item.profPercentDeal ?? 0));
      setUnitAMisPercent('0');
      setUnitARoundUpSale(String(item.roundUpSale ?? item.roundUp ?? 0));
      setUnitARoundUpMrp(String(item.roundUpMrp ?? 0));
      setUnitASalePrice(String(item.saleRate || 0));
      setUnitAMrp(String(item.mrp || 0));
      setUnitAActive(true);
    }

    // Unit B
    if (item.unitB) {
      setUnitBName(item.unitB.unitName || '');
      const conv = Number(item.unitB.conversionFactor ?? 40);
      setUnitBConversion(String(conv));
      const aBasic = Number(item.unitA?.basicPrice ?? item.purchaseRate ?? 0);
      const computedBBasic = conv > 0 ? round2(aBasic / conv) : 0;
      const bBasic = item.unitB.basicPrice !== undefined ? item.unitB.basicPrice : computedBBasic;
      setUnitBBasicPrice(String(bBasic));
      setIsUnitBBasicCustomized(Boolean(item.unitB.basicPrice !== undefined && item.unitB.basicPrice !== computedBBasic));
      setUnitBGstPercent(String(item.unitB.gstPercent ?? 0));
      setUnitBTranPercent(String(item.unitB.tranPercent ?? 0));
      setUnitBProfAm(String(item.unitB.profPercentAm ?? 0));
      setUnitBProfDeal(String(item.unitB.profPercentDeal ?? item.unitB.profPercent ?? 0));
      setUnitBMisPercent(String(item.unitB.misPercent ?? 0));
      setUnitBRoundUpSale(String(item.unitB.roundUpSale ?? item.unitB.roundUp ?? 0));
      setUnitBRoundUpMrp(String(item.unitB.roundUpMrp ?? 0));
      setUnitBSalePrice(String(item.unitB.salePrice ?? 0));
      setUnitBMrp(String(item.unitB.mrp ?? 0));
      setUnitBActive(item.unitB.isActive !== false);

      const bProfDeal = String(item.unitB.profPercentDeal ?? item.unitB.profPercent ?? 0);
      const bProfAm = String(item.unitB.profPercentAm ?? 0);
      const aProfDeal = String(item.unitA?.profPercentDeal ?? item.unitA?.profPercent ?? item.profPercentDeal ?? 0);
      const aProfAm = String(item.unitA?.profPercentAm ?? item.profPercentAm ?? 0);
      setIsUnitBProfCustomized(bProfDeal !== aProfDeal || bProfAm !== aProfAm);
    } else {
      setUnitBName('');
      setUnitBConversion('0');
      setUnitBBasicPrice(String(item.purchaseRate || 0));
      setUnitBGstPercent(String(item.gstPercent || 0));
      setUnitBTranPercent('0');
      setUnitBProfAm('0');
      setUnitBProfDeal('0');
      setUnitBMisPercent('0');
      setUnitBRoundUpSale('0');
      setUnitBRoundUpMrp('0');
      setUnitBSalePrice(String(item.saleRate || 0));
      setUnitBMrp(String(item.mrp || 0));
      setUnitBActive(true);
      setIsUnitBProfCustomized(false);
    }

    setMinStock(String(item.minStock || 0));
    setOpeningStock(String(item.openingStock || 0));
    setDisableRestockNotification(Boolean(item.disableRestockNotification));
    showToast(viewOnly ? `Viewing ${item.name}` : `Loaded ${item.name} for editing`, 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Add new item: Unit A & B blank, Secondary Unit OFF, Disable Restock Alert ON
  const handleCreateNew = () => {
    setSelectedItemId(null);
    setIsTouched(false);
    setIsJustSaved(false);
    setIsViewOnly(false);
    setHasSecondaryUnit(false);
    setSno(StockEngine.getNextItemSno());
    setName('');
    setHsn('');
    setDescription('');
    setCategory('');
    if (suppliers.length > 0) setSupplierId(suppliers[0].id);
    setIsActive(true);
    setDisableRestockNotification(true);

    // Keep Unit A & B unit names BLANK on Add New!
    setUnitAName('');
    setUnitABasicPrice('0');
    setUnitAGstPercent('0');
    setUnitATranPercent('0');
    setUnitAProfAm('0');
    setUnitAProfDeal('0');
    setUnitAMisPercent('0');
    setUnitARoundUpSale('0');
    setUnitARoundUpMrp('0');
    setUnitASalePrice('0');
    setUnitAMrp('0');
    setUnitAActive(true);

    setUnitBName('');
    setUnitBConversion('0');
    setUnitBBasicPrice('0');
    setUnitBGstPercent('0');
    setUnitBTranPercent('0');
    setUnitBProfAm('0');
    setUnitBProfDeal('0');
    setUnitBMisPercent('0');
    setUnitBRoundUpSale('0');
    setUnitBRoundUpMrp('0');
    setUnitBSalePrice('0');
    setUnitBMrp('0');
    setUnitBActive(true);
    setIsUnitBProfCustomized(false);
    setIsUnitBBasicCustomized(false);

    setMinStock('0');
    setOpeningStock('0');
    showToast('Ready to create new item (Units blank)', 'info');
  };

  // Repeat / Clone Item
  const handleRepeat = () => {
    if (!name.trim()) {
      showToast('No item loaded to repeat', 'error');
      return;
    }
    setSelectedItemId(null);
    setSno(StockEngine.getNextItemSno());
    setName(`${name} (COPY)`);
    setIsTouched(true);
    setIsViewOnly(false);
    showToast('Item duplicated. Modify and click Save.', 'info');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewOnly) {
      setIsEditPromptOpen(true);
      return;
    }
    if (!name.trim()) {
      showAlert('Item Name is required', 'Validation Error', 'error');
      return;
    }

    const finalSno = sno.trim() || StockEngine.getNextItemSno();
    const existing = db.getItemBySno(finalSno);
    if (existing && existing.id !== selectedItemId) {
      showAlert(`Item Code / S.No. "${finalSno}" is already used by "${existing.name}"`, 'Duplicate Code', 'error');
      return;
    }

    // Ask for confirmation before creating/updating item
    setIsSaveConfirmOpen(true);
  };

  const executeSaveItem = () => {
    setIsSaveConfirmOpen(false);
    const finalSno = sno.trim() || StockEngine.getNextItemSno();
    const supObj = suppliers.find(s => s.id === supplierId);

    const itemRecord: Item = {
      id: selectedItemId || `item-${Date.now()}`,
      sno: finalSno,
      name: name.trim().toUpperCase(),
      hsn: hsn.trim(),
      description: description.trim(),
      category: category.trim(),
      supplierId: supplierId || undefined,
      supplierName: supObj?.name,
      unit: unitAName.trim() || 'Pcs',
      hasSecondaryUnit,
      minStock: Number(minStock) || 0,
      openingStock: Number(openingStock) || 0,
      purchaseRate: Number(unitABasicPrice) || 0,
      saleRate: Number(unitASalePrice) || unitABreakdown.salePrice,
      mrp: Number(unitAMrp) || unitABreakdown.mrp,
      gstPercent: Number(unitAGstPercent) || 0,
      roundUp: Number(unitARoundUpSale) || 0,
      roundUpSale: Number(unitARoundUpSale) || 0,
      roundUpMrp: Number(unitARoundUpMrp) || 0,
      profPercentAm: Number(unitAProfAm) || 0,
      profPercentDeal: Number(unitAProfDeal) || 0,
      unitA: {
        unitName: unitAName.trim() || 'Unit A',
        basicPrice: Number(unitABasicPrice) || 0,
        gstPercent: Number(unitAGstPercent) || 0,
        tranPercent: Number(unitATranPercent) || 0,
        profPercent: Number(unitAProfDeal) || 0,
        profPercentAm: Number(unitAProfAm) || 0,
        profPercentDeal: Number(unitAProfDeal) || 0,
        misPercent: Number(unitAMisPercent) || 0,
        nettPrice: unitABreakdown.nettPrice,
        roundUp: Number(unitARoundUpSale) || 0,
        roundUpSale: Number(unitARoundUpSale) || 0,
        roundUpMrp: Number(unitARoundUpMrp) || 0,
        salePrice: Number(unitASalePrice) || unitABreakdown.salePrice,
        mrp: Number(unitAMrp) || unitABreakdown.mrp,
        isActive: unitAActive
      },
      unitB: hasSecondaryUnit ? {
        unitName: unitBName.trim() || 'Unit B',
        conversionFactor: Number(unitBConversion) || 1,
        basicPrice: Number(unitBBasicPrice) || 0,
        gstPercent: Number(unitBGstPercent) || 0,
        tranPercent: Number(unitBTranPercent) || 0,
        profPercent: Number(unitBProfDeal) || 0,
        profPercentAm: Number(unitBProfAm) || 0,
        profPercentDeal: Number(unitBProfDeal) || 0,
        misPercent: Number(unitBMisPercent) || 0,
        nettPrice: unitBBreakdown.nettPrice,
        roundUp: Number(unitBRoundUpSale) || 0,
        roundUpSale: Number(unitBRoundUpSale) || 0,
        roundUpMrp: Number(unitBRoundUpMrp) || 0,
        salePrice: Number(unitBSalePrice) || unitBBreakdown.salePrice,
        mrp: Number(unitBMrp) || unitBBreakdown.mrp,
        isActive: unitBActive
      } : undefined,
      isActive,
      disableRestockNotification,
      createdAt: new Date().toISOString()
    };

    const isUpdating = Boolean(selectedItemId);
    db.saveItem(itemRecord);
    if (isUpdating) {
      setIsJustSaved(true);
      setIsTouched(false);
      setIsViewOnly(false);
      showToast(`Item "${itemRecord.name}" updated successfully!`, 'success');
    } else {
      setIsJustSaved(false);
      setIsViewOnly(false);
      showToast(`Item "${itemRecord.name}" created successfully!`, 'success');
      handleCreateNew();
    }
  };

  const handleDelete = () => {
    if (!selectedItemId) {
      showToast('Please select an item to delete', 'error');
      return;
    }
    if (!hasPermission('MANAGE_MASTERS')) {
      showToast('You do not have permission to delete items', 'error');
      return;
    }
    setDeleteDialog({ isOpen: true, id: selectedItemId, name });
  };

  const confirmDelete = async () => {
    if (deleteDialog.id) {
      await db.deleteItem(deleteDialog.id);
      showToast(`Item "${deleteDialog.name}" deleted.`, 'info');
      setDeleteDialog({ isOpen: false, id: '', name: '' });
      handleCreateNew();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Load item directly in Edit mode when navigated from Reports
  useEffect(() => {
    if (pendingEditItemId) {
      const target = items.find(it => it.id === pendingEditItemId);
      if (target) {
        loadItemIntoForm(target, false);
      }
      setPendingEditItemId(null);
    }
  }, [pendingEditItemId, items]);

  // Prev / Next navigation across items list
  const handleNavigateItem = (direction: 'prev' | 'next') => {
    if (items.length === 0) return;
    const currentIdx = selectedItemId ? items.findIndex(it => it.id === selectedItemId) : -1;
    let nextIdx = 0;
    if (direction === 'next') {
      nextIdx = currentIdx < items.length - 1 ? currentIdx + 1 : 0;
    } else {
      nextIdx = currentIdx > 0 ? currentIdx - 1 : items.length - 1;
    }
    loadItemIntoForm(items[nextIdx], false);
  };

  // Filtered summaries for bottom table matching mockup filters
  const filteredSummaries = useMemo(() => {
    return stockSummaries.filter(s => {
      if (filterCategory !== 'ALL' && s.item.category && s.item.category.toLowerCase() !== filterCategory.toLowerCase()) {
        return false;
      }
      if (filterItem !== 'ALL' && s.item.name.toLowerCase() !== filterItem.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [stockSummaries, filterCategory, filterItem]);

  // Reset currentPage to 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filterCategory, filterItem, pageSize]);

  const totalEntries = filteredSummaries.length;
  const numericPageSize = pageSize === 'ALL' ? (totalEntries || 1) : Number(pageSize);
  const totalPages = pageSize === 'ALL' || totalEntries === 0 ? 1 : Math.ceil(totalEntries / numericPageSize);

  // Paginated summaries for table display
  const paginatedSummaries = useMemo(() => {
    if (pageSize === 'ALL') return filteredSummaries;
    const start = (currentPage - 1) * numericPageSize;
    return filteredSummaries.slice(start, start + numericPageSize);
  }, [filteredSummaries, currentPage, pageSize, numericPageSize]);

  const startEntry = totalEntries === 0 ? 0 : (currentPage - 1) * numericPageSize + 1;
  const endEntry = pageSize === 'ALL' ? totalEntries : Math.min(currentPage * numericPageSize, totalEntries);

  const pageButtons = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  }, [totalPages, currentPage]);

  const isEditing = Boolean(selectedItemId && !isViewOnly);
  const isViewing = Boolean(selectedItemId && isViewOnly);
  const isCreating = Boolean(!selectedItemId && !isJustSaved);

  const cardStateClass = isJustSaved
    ? 'is-saved-yellow'
    : isViewing
    ? 'is-initial-blue'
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
        setIsNameDropdownOpen(false);
        const form = e.currentTarget;
        const focusable = Array.from(
          form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
            'input:not([disabled]):not([readonly]):not([type="hidden"]):not([type="checkbox"]), select:not([disabled]), button[type="submit"]'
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
      {/* Top Header Strip */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="pill-header-lavender" style={{ fontSize: '1.25rem', padding: '6px 36px', fontWeight: 900 }}>
            ITEM
          </div>
          {isJustSaved ? (
            <span className="active-mode-indicator is-saved" style={{ padding: '4px 14px', borderRadius: '16px', fontWeight: 800, fontSize: '0.82rem' }}>
              ● Saved / Updated Just Now
            </span>
          ) : isViewing ? (
            <span className="active-mode-indicator is-initial" style={{ padding: '4px 14px', borderRadius: '16px', background: '#FEF3C7', color: '#92400E', border: '1px solid #F59E0B', fontWeight: 800, fontSize: '0.82rem' }}>
              ● Viewing Item (Double-Click to Edit)
            </span>
          ) : isEditing ? (
            <span className="active-mode-indicator is-editing" style={{ padding: '4px 14px', borderRadius: '16px', background: '#FCE7F3', color: '#BE185D', border: '1px solid #F472B6', fontWeight: 800, fontSize: '0.82rem' }}>
              ● Editing Item: {name || sno}
            </span>
          ) : (
            <span className="active-mode-indicator is-creating" style={{ padding: '4px 14px', borderRadius: '16px', background: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC', fontWeight: 800, fontSize: '0.82rem' }}>
              ● Creating New Item
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: '#4B5563', background: '#FFFFFF', padding: '5px 12px', borderRadius: '8px', border: '1px solid #E5E7EB' }}>
            <span><b>Ctrl+S:</b> Save Item</span>
            <span style={{ color: '#D1D5DB' }}>|</span>
            <span><b>Alt+N:</b> New Item</span>
            <span style={{ color: '#D1D5DB' }}>|</span>
            <span><b>Alt+P:</b> Print</span>
          </div>

          <button
            type="button"
            onClick={() => setIsExcelImportOpen(true)}
            style={{
              background: '#F0FDF4',
              color: '#166534',
              border: '1.5px solid #86EFAC',
              borderRadius: '20px',
              padding: '6px 16px',
              fontWeight: 800,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <FileSpreadsheet size={15} color="#16A34A" />
            Import from Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Main Form Container */}
      <div
        className={`dynamic-entry-card ${cardStateClass}`}
        style={{
          borderRadius: '12px',
          padding: '20px',
          maxWidth: '1240px',
          width: '100%',
          margin: '0 auto 24px'
        }}
      >
        <form onSubmit={handleSave} onKeyDown={handleFormKeyDown} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Top Toggles Bar matching mockup */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '8px 12px',
              border: '1.5px solid #000000',
              borderRadius: '8px',
              background: '#FFFFFF'
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 800, fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={e => { setIsTouched(true); setIsActive(e.target.checked); }}
                style={{ width: '16px', height: '16px' }}
              />
              Active Item
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 800, fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={disableRestockNotification}
                onChange={e => { setIsTouched(true); setDisableRestockNotification(e.target.checked); }}
                style={{ width: '16px', height: '16px' }}
              />
              Disable Restock Alert
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 800, fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={hasSecondaryUnit}
                onChange={e => { setIsTouched(true); setHasSecondaryUnit(e.target.checked); }}
                style={{ width: '16px', height: '16px' }}
              />
              Secondary Unit (Unit B) ON
            </label>
          </div>

          {/* Centered ITEM NAME header with Prev << | Input + Dropdown + Clear | >> Next matching Image 2 */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
            <label style={{ fontWeight: 900, fontSize: '1.05rem', color: '#2563EB', letterSpacing: '0.03em' }}>
              ITEM NAME
            </label>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', width: '100%', maxWidth: '720px' }}>
              <button
                type="button"
                onClick={() => handleNavigateItem('prev')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#2563EB',
                  fontWeight: 900,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  padding: '4px 8px'
                }}
                title="Load Previous Item"
              >
                Prev &lt;&lt;
              </button>

              <div ref={nameDropdownRef} style={{ position: 'relative', flex: 1 }}>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    ref={itemNameInputRef}
                    type="text"
                    className="input-text-clean"
                    value={name}
                    onFocus={() => setIsNameDropdownOpen(true)}
                    onChange={e => {
                      setIsTouched(true);
                      setName(e.target.value);
                      setIsNameDropdownOpen(true);
                      const matched = items.find(it => it.name.toUpperCase() === e.target.value.trim().toUpperCase());
                      if (matched) {
                        loadItemIntoForm(matched, false);
                      }
                    }}
                    placeholder="e.g. ASTER / PRINTING SHEET 70 GSM"
                    required
                    style={{ width: '100%', fontWeight: 800, paddingRight: '52px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setIsNameDropdownOpen(prev => !prev)}
                    style={{
                      position: 'absolute',
                      right: name ? '28px' : '8px',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#374151',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '2px'
                    }}
                    title="Toggle item list"
                  >
                    <ChevronDown size={16} />
                  </button>
                  {name && (
                    <button
                      type="button"
                      onClick={() => {
                        setName('');
                        setSelectedItemId(null);
                        setIsNameDropdownOpen(true);
                        itemNameInputRef.current?.focus();
                      }}
                      style={{
                        position: 'absolute',
                        right: '6px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#6B7280',
                        display: 'flex',
                        alignItems: 'center',
                        padding: '2px'
                      }}
                      title="Clear item name"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                {isNameDropdownOpen && filteredItemSuggestions.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 100,
                      background: '#FFFFFF',
                      border: '1.5px solid #000000',
                      borderRadius: '6px',
                      boxShadow: '0 6px 16px rgba(0,0,0,0.15)',
                      maxHeight: '280px',
                      overflowY: 'auto',
                      marginTop: '2px'
                    }}
                  >
                    {filteredItemSuggestions.map(it => (
                      <div
                        key={it.id}
                        onClick={() => {
                          loadItemIntoForm(it, false);
                          setIsNameDropdownOpen(false);
                        }}
                        style={{
                          padding: '8px 12px',
                          cursor: 'pointer',
                          borderBottom: '1px solid #F3F4F6',
                          fontSize: '0.85rem',
                          fontWeight: 700,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = '#EFF6FF')}
                        onMouseLeave={e => (e.currentTarget.style.background = '#FFFFFF')}
                      >
                        <span style={{ color: '#000000' }}>{it.name}</span>
                        {it.category && (
                          <span style={{ fontSize: '0.75rem', color: '#6B7280', fontWeight: 600 }}>
                            {it.category}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleNavigateItem('next')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#2563EB',
                  fontWeight: 900,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  padding: '4px 8px'
                }}
                title="Load Next Item"
              >
                &gt;&gt; Next
              </button>
            </div>
          </div>

          {/* Row 2: Description, HSN Code (Optional), Category, Supplier (Alphabetical A-Z) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.9fr 1fr 1.2fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 800, fontSize: '0.82rem', marginBottom: '3px' }}>
                Description
              </label>
              <input
                type="text"
                className="input-text-clean"
                value={description}
                onChange={e => { setIsTouched(true); setDescription(e.target.value); }}
                placeholder="e.g. High Quality Glossy Aster Sheets"
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 800, fontSize: '0.82rem', marginBottom: '3px' }}>
                HSN Code (Optional)
              </label>
              <input
                type="text"
                className="input-text-clean"
                value={hsn}
                onChange={e => { setIsTouched(true); setHsn(e.target.value); }}
                placeholder="e.g. 4802"
                style={{ width: '100%', fontFamily: 'monospace' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 800, fontSize: '0.82rem', marginBottom: '3px' }}>
                Category
              </label>
              <input
                type="text"
                list="category-suggestions"
                className="input-text-clean"
                value={category}
                onChange={e => { setIsTouched(true); setCategory(e.target.value); }}
                placeholder="e.g. Paper & Sheets"
                style={{ width: '100%' }}
              />
              <datalist id="category-suggestions">
                {existingCategories.map(cat => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 800, fontSize: '0.82rem', marginBottom: '3px' }}>
                Supplier (Alphabetical A-Z)
              </label>
              <select
                className="input-text-clean"
                value={supplierId}
                onChange={e => { setIsTouched(true); setSupplierId(e.target.value); }}
                style={{ width: '100%', fontWeight: 700 }}
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* UNIT-A SECTION matching mockup */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #000000', borderRadius: '8px', padding: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontWeight: 900, fontSize: '0.95rem' }}>UNIT-A :</span>
                <input
                  type="text"
                  className="input-text-clean"
                  value={unitAName}
                  onChange={e => { setIsTouched(true); setUnitAName(e.target.value); }}
                  style={{ width: '90px', color: '#DC2626', fontWeight: 900, textAlign: 'center' }}
                  placeholder=""
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={unitAActive}
                  onChange={e => { setIsTouched(true); setUnitAActive(e.target.checked); }}
                />
                Active
              </label>
            </div>

            {/* Pricing 10-column Grid */}
            <div className="pricing-calc-scroll-wrapper">
              <div className="pricing-calc-grid-10">
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>Besic Price</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitABasicPrice}
                    onChange={e => handleUnitABasicPriceChange(e.target.value)}
                    style={{ textAlign: 'center', fontWeight: 700 }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.basicPrice}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>GST %</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitAGstPercent}
                    onChange={e => handleUnitAChange('gst', e.target.value)}
                    style={{ textAlign: 'center', fontWeight: 700 }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.gstAmt}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>tran%</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitATranPercent}
                    onChange={e => handleUnitAChange('tran', e.target.value)}
                    style={{ textAlign: 'center', fontWeight: 700 }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.tranAmt}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>mis%</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitAMisPercent}
                    onChange={e => handleUnitAChange('mis', e.target.value)}
                    style={{ textAlign: 'center', fontWeight: 700 }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.misAmt}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#6D28D9' }}>Prof% -S</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitAProfDeal}
                    onChange={e => handleUnitAChange('profDeal', e.target.value)}
                    style={{ textAlign: 'center', fontWeight: 700, borderColor: '#8B5CF6' }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.profDealAmt}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#6D28D9' }}>Round-S</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitARoundUpSale}
                    onChange={e => { setIsTouched(true); setUnitARoundUpSale(e.target.value); }}
                    style={{ textAlign: 'center', fontWeight: 700, borderColor: '#8B5CF6' }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.roundUpSale}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#6D28D9' }}>Sale Price</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitABreakdown.salePrice}
                    readOnly
                    style={{ textAlign: 'center', fontWeight: 900, color: '#6D28D9', background: '#F5F3FF' }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.salePrice}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#1E40AF' }}>Prof% -M</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitAProfAm}
                    onChange={e => handleUnitAChange('profAm', e.target.value)}
                    style={{ textAlign: 'center', fontWeight: 700, borderColor: '#3B82F6' }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.profAmAmt}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#1E40AF' }}>Round-M</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitARoundUpMrp}
                    onChange={e => { setIsTouched(true); setUnitARoundUpMrp(e.target.value); }}
                    style={{ textAlign: 'center', fontWeight: 700, borderColor: '#3B82F6' }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.roundUpMrp}</div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#1E40AF' }}>mrp</label>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitABreakdown.mrp}
                    readOnly
                    style={{ textAlign: 'center', fontWeight: 900, color: '#1E40AF', background: '#EFF6FF' }}
                  />
                  <div className="subtext-calc-red">{unitABreakdown.mrp}</div>
                </div>
              </div>
            </div>
          </div>

          {/* UNIT-B SECTION matching mockup */}
          {hasSecondaryUnit && (
            <div style={{ background: '#FFFFFF', border: '1.5px solid #000000', borderRadius: '8px', padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 900, fontSize: '0.95rem' }}>UNIT-B :</span>
                  <input
                    type="text"
                    className="input-text-clean"
                    value={unitBName}
                    onChange={e => { setIsTouched(true); setUnitBName(e.target.value); }}
                    style={{ width: '80px', color: '#DC2626', fontWeight: 900, textAlign: 'center' }}
                    placeholder=""
                  />
                  <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>1 {unitAName.trim() ? unitAName : ''} =</span>
                  <input
                    type="number"
                    step="any"
                    className="input-text-clean"
                    value={unitBConversion}
                    onChange={e => handleUnitBConversionChange(e.target.value)}
                    style={{ width: '60px', textAlign: 'center', fontWeight: 900, color: '#059669' }}
                  />
                  <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>{unitBName.trim() ? unitBName : ''}</span>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={unitBActive}
                    onChange={e => { setIsTouched(true); setUnitBActive(e.target.checked); }}
                  />
                  Active Unit B
                </label>
              </div>

              {/* Pricing 10-column Grid for Unit B */}
              <div className="pricing-calc-scroll-wrapper">
                <div className="pricing-calc-grid-10">
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>Besic Price</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBBasicPrice}
                      onChange={e => {
                        setIsTouched(true);
                        setIsUnitBBasicCustomized(true);
                        setUnitBBasicPrice(e.target.value);
                      }}
                      style={{ textAlign: 'center', fontWeight: 700 }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.basicPrice}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>GST %</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBGstPercent}
                      onChange={e => { setIsTouched(true); setUnitBGstPercent(e.target.value); }}
                      style={{ textAlign: 'center', fontWeight: 700 }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.gstAmt}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>tran%</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBTranPercent}
                      onChange={e => { setIsTouched(true); setUnitBTranPercent(e.target.value); }}
                      style={{ textAlign: 'center', fontWeight: 700 }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.tranAmt}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block' }}>mis%</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBMisPercent}
                      onChange={e => { setIsTouched(true); setUnitBMisPercent(e.target.value); }}
                      style={{ textAlign: 'center', fontWeight: 700 }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.misAmt}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#6D28D9' }}>Prof% -S</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBProfDeal}
                      onChange={e => {
                        setIsTouched(true);
                        setIsUnitBProfCustomized(true);
                        setUnitBProfDeal(e.target.value);
                      }}
                      style={{ textAlign: 'center', fontWeight: 700, borderColor: '#8B5CF6' }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.profDealAmt}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#6D28D9' }}>Round-S</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBRoundUpSale}
                      onChange={e => { setIsTouched(true); setUnitBRoundUpSale(e.target.value); }}
                      style={{ textAlign: 'center', fontWeight: 700, borderColor: '#8B5CF6' }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.roundUpSale}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#6D28D9' }}>Sale Price</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBBreakdown.salePrice}
                      readOnly
                      style={{ textAlign: 'center', fontWeight: 900, color: '#6D28D9', background: '#F5F3FF' }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.salePrice}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#1E40AF' }}>Prof% -M</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBProfAm}
                      onChange={e => {
                        setIsTouched(true);
                        setIsUnitBProfCustomized(true);
                        setUnitBProfAm(e.target.value);
                      }}
                      style={{ textAlign: 'center', fontWeight: 700, borderColor: '#3B82F6' }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.profAmAmt}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#1E40AF' }}>Round-M</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBRoundUpMrp}
                      onChange={e => { setIsTouched(true); setUnitBRoundUpMrp(e.target.value); }}
                      style={{ textAlign: 'center', fontWeight: 700, borderColor: '#3B82F6' }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.roundUpMrp}</div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, display: 'block', color: '#1E40AF' }}>mrp</label>
                    <input
                      type="number"
                      step="any"
                      className="input-text-clean"
                      value={unitBBreakdown.mrp}
                      readOnly
                      style={{ textAlign: 'center', fontWeight: 900, color: '#1E40AF', background: '#EFF6FF' }}
                    />
                    <div className="subtext-calc-red">{unitBBreakdown.mrp}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Stock Thresholds */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', marginBottom: '3px' }}>
                Min Stock (Reorder Alert Threshold)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                className="input-text-clean"
                value={minStock}
                onChange={e => { setIsTouched(true); setMinStock(e.target.value); }}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', marginBottom: '3px' }}>
                Opening Stock
              </label>
              <input
                type="number"
                step="any"
                min="0"
                className="input-text-clean"
                value={openingStock}
                onChange={e => { setIsTouched(true); setOpeningStock(e.target.value); }}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          {/* Action Buttons row with distinct differentiated backgrounds */}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '16px' }}>
            <button
              type="button"
              onClick={handleCreateNew}
              style={{
                background: '#E0F2FE',
                color: '#0369A1',
                border: '2px solid #38BDF8',
                borderRadius: '20px',
                padding: '6px 22px',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(2, 132, 199, 0.15)'
              }}
            >
              Add New
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectedItemId) setIsViewOnly(false);
                else showToast('Select an item from the list below to edit', 'info');
              }}
              style={{
                background: '#FEF3C7',
                color: '#B45309',
                border: '2px solid #F59E0B',
                borderRadius: '20px',
                padding: '6px 22px',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(245, 158, 11, 0.15)'
              }}
            >
              Edit
            </button>

            <button
              type="button"
              onClick={handleRepeat}
              style={{
                background: '#EDE9FE',
                color: '#6D28D9',
                border: '2px solid #8B5CF6',
                borderRadius: '20px',
                padding: '6px 22px',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(139, 92, 246, 0.15)'
              }}
            >
              Repit
            </button>

            <button
              type="button"
              onClick={handleDelete}
              style={{
                background: '#FEE2E2',
                color: '#DC2626',
                border: '2px solid #EF4444',
                borderRadius: '20px',
                padding: '6px 22px',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: selectedItemId ? 'pointer' : 'not-allowed',
                opacity: selectedItemId ? 1 : 0.6,
                boxShadow: '0 2px 4px rgba(239, 68, 68, 0.15)'
              }}
            >
              Del
            </button>

            <button
              type="submit"
              style={{
                background: '#86EFAC',
                color: '#15803D',
                border: '2px solid #16A34A',
                borderRadius: '20px',
                padding: '8px 36px',
                fontWeight: 900,
                fontSize: '1.05rem',
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(22, 163, 74, 0.25)'
              }}
            >
              Save
            </button>

            <button
              type="button"
              onClick={handlePrint}
              style={{
                background: '#CCFBF1',
                color: '#0F766E',
                border: '2px solid #14B8A6',
                borderRadius: '20px',
                padding: '6px 22px',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(20, 184, 166, 0.15)'
              }}
            >
              Print
            </button>
          </div>
        </form>
      </div>

      {/* BOTTOM REGISTER & TABLE matching mockup */}
      <div style={{ maxWidth: '1240px', width: '100%', margin: '0 auto' }}>
        {/* Filters row above table */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', marginBottom: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showCategoryWise}
                onChange={e => setShowCategoryWise(e.target.checked)}
                style={{ width: '16px', height: '16px' }}
              />
              Show Category Wise
            </label>

            {/* Searchable Category Filter */}
            <div ref={categoryFilterRef} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>Select Cate. :</span>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setIsCategorySearchOpen(prev => !prev)}
                  style={{
                    border: '1.5px solid #000000',
                    borderRadius: '4px',
                    padding: '4px 10px',
                    fontWeight: 800,
                    fontSize: '0.85rem',
                    background: '#FFFFFF',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    minWidth: '130px',
                    justifyContent: 'space-between'
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>
                    {filterCategory === 'ALL' ? 'Q ALL' : filterCategory}
                  </span>
                  <ChevronDown size={14} />
                </button>

                {isCategorySearchOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      marginTop: '4px',
                      background: '#FFFFFF',
                      border: '2px solid #000000',
                      borderRadius: '6px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                      zIndex: 100,
                      minWidth: '200px',
                      maxHeight: '260px',
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden'
                    }}
                  >
                    <div style={{ padding: '6px', borderBottom: '1px solid #E5E7EB', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Search size={14} color="#6B7280" />
                      <input
                        type="text"
                        placeholder="Search category..."
                        value={categorySearchText}
                        onChange={e => setCategorySearchText(e.target.value)}
                        autoFocus
                        style={{
                          width: '100%',
                          border: 'none',
                          outline: 'none',
                          fontSize: '0.82rem',
                          fontWeight: 700
                        }}
                      />
                      {categorySearchText && (
                        <button
                          type="button"
                          onClick={() => setCategorySearchText('')}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                        >
                          <X size={13} color="#9CA3AF" />
                        </button>
                      )}
                    </div>
                    <div style={{ overflowY: 'auto', flex: 1, maxHeight: '200px' }}>
                      <div
                        onClick={() => {
                          setFilterCategory('ALL');
                          setIsCategorySearchOpen(false);
                          setCategorySearchText('');
                        }}
                        style={{
                          padding: '6px 10px',
                          cursor: 'pointer',
                          fontWeight: filterCategory === 'ALL' ? 900 : 700,
                          fontSize: '0.82rem',
                          background: filterCategory === 'ALL' ? '#EFF6FF' : 'transparent',
                          borderBottom: '1px solid #F3F4F6'
                        }}
                      >
                        Q ALL
                      </div>
                      {filteredCategorySuggestions.map(c => (
                        <div
                          key={c}
                          onClick={() => {
                            setFilterCategory(c);
                            setIsCategorySearchOpen(false);
                            setCategorySearchText('');
                            if (filterItem !== 'ALL') {
                              const itObj = items.find(i => i.name.toLowerCase() === filterItem.toLowerCase());
                              if (!itObj || !itObj.category || itObj.category.toLowerCase() !== c.toLowerCase()) {
                                setFilterItem('ALL');
                                setItemFilterSearchText('');
                              }
                            }
                          }}
                          style={{
                            padding: '6px 10px',
                            cursor: 'pointer',
                            fontWeight: filterCategory === c ? 900 : 700,
                            fontSize: '0.82rem',
                            background: filterCategory === c ? '#EFF6FF' : 'transparent',
                            borderBottom: '1px solid #F3F4F6'
                          }}
                        >
                          {c}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Searchable Item Filter strictly filtered by Category */}
            <div ref={itemFilterRef} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>Select Item :</span>
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setIsItemFilterOpen(prev => !prev)}
                  style={{
                    border: '1.5px solid #000000',
                    borderRadius: '4px',
                    padding: '4px 10px',
                    fontWeight: 800,
                    fontSize: '0.85rem',
                    background: '#FFFFFF',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    minWidth: '150px',
                    justifyContent: 'space-between'
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px' }}>
                    {filterItem === 'ALL' ? 'Q ALL' : filterItem}
                  </span>
                  <ChevronDown size={14} />
                </button>

                {isItemFilterOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      marginTop: '4px',
                      background: '#FFFFFF',
                      border: '2px solid #000000',
                      borderRadius: '6px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                      zIndex: 100,
                      minWidth: '240px',
                      maxHeight: '280px',
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden'
                    }}
                  >
                    <div style={{ padding: '6px', borderBottom: '1px solid #E5E7EB', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Search size={14} color="#6B7280" />
                      <input
                        type="text"
                        placeholder="Type item name to search..."
                        value={itemFilterSearchText}
                        onChange={e => setItemFilterSearchText(e.target.value)}
                        autoFocus
                        style={{
                          width: '100%',
                          border: 'none',
                          outline: 'none',
                          fontSize: '0.82rem',
                          fontWeight: 700
                        }}
                      />
                      {itemFilterSearchText && (
                        <button
                          type="button"
                          onClick={() => setItemFilterSearchText('')}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                        >
                          <X size={13} color="#9CA3AF" />
                        </button>
                      )}
                    </div>
                    <div style={{ overflowY: 'auto', flex: 1, maxHeight: '220px' }}>
                      <div
                        onClick={() => {
                          setFilterItem('ALL');
                          setIsItemFilterOpen(false);
                          setItemFilterSearchText('');
                        }}
                        style={{
                          padding: '6px 10px',
                          cursor: 'pointer',
                          fontWeight: filterItem === 'ALL' ? 900 : 700,
                          fontSize: '0.82rem',
                          background: filterItem === 'ALL' ? '#EFF6FF' : 'transparent',
                          borderBottom: '1px solid #F3F4F6'
                        }}
                      >
                        Q ALL
                      </div>
                      {filteredItemFilterSuggestions.length === 0 ? (
                        <div style={{ padding: '10px', fontSize: '0.8rem', color: '#9CA3AF', textAlign: 'center' }}>
                          No items match {filterCategory !== 'ALL' ? `in ${filterCategory}` : ''}
                        </div>
                      ) : (
                        filteredItemFilterSuggestions.map(it => (
                          <div
                            key={it.id}
                            onClick={() => {
                              setFilterItem(it.name);
                              setIsItemFilterOpen(false);
                              setItemFilterSearchText('');
                            }}
                            style={{
                              padding: '6px 10px',
                              cursor: 'pointer',
                              fontWeight: filterItem === it.name ? 900 : 700,
                              fontSize: '0.82rem',
                              background: filterItem === it.name ? '#EFF6FF' : 'transparent',
                              borderBottom: '1px solid #F3F4F6'
                            }}
                          >
                            <div style={{ fontWeight: 800 }}>{it.name}</div>
                            {it.category && (
                              <div style={{ fontSize: '0.72rem', color: '#6B7280' }}>{it.category}</div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Show Entries Selector matching user requirement */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', fontWeight: 800 }}>
            <span>Show</span>
            <select
              value={pageSize}
              onChange={e => setPageSize(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              style={{
                border: '1.5px solid #000000',
                borderRadius: '4px',
                padding: '3px 8px',
                fontWeight: 800,
                fontSize: '0.85rem',
                background: '#FFFFFF',
                cursor: 'pointer'
              }}
            >
              <option value={10}>10</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
              <option value="ALL">All</option>
            </select>
            <span>entries</span>
          </div>
        </div>

        {/* Register Table with Lavender Header #D4C4FB */}
        <div style={{ background: '#FFFFFF', border: '2px solid #000000', borderRadius: '4px', overflow: 'hidden' }}>
          <div className="table-responsive-wrapper">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#D4C4FB', borderBottom: '2px solid #000000' }}>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem' }}>
                    ITEM
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem' }}>
                    SUPPLIER
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem', width: '70px', textAlign: 'center' }}>
                    UNIT A
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem', width: '80px', textAlign: 'right' }}>
                    BASIC PRICE
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem', width: '80px', textAlign: 'right' }}>
                    SALE PRICE
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem', width: '70px', textAlign: 'right' }}>
                    MRP
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem', width: '70px', textAlign: 'center' }}>
                    LIVE STOCK
                  </th>
                  <th style={{ padding: '8px 10px', borderRight: '1px solid #000000', fontWeight: 900, fontSize: '0.82rem', width: '70px', textAlign: 'center' }}>
                    RE-STOCK
                  </th>
                  <th style={{ padding: '8px 10px', fontWeight: 900, fontSize: '0.82rem', width: '90px', textAlign: 'center' }}>
                    ACTION
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#9CA3AF', fontWeight: 700, fontSize: '0.88rem' }}>
                      No items match current filters.
                    </td>
                  </tr>
                ) : (
                  paginatedSummaries.map(s => {
                    const it = s.item;
                    const isSelected = selectedItemId === it.id;
                    const unitName = it.unitA?.unitName || it.unit || 'PCS';
                    const basicPrice = it.unitA?.basicPrice ?? it.purchaseRate ?? 0;
                    const salePrice = it.unitA?.salePrice ?? it.saleRate ?? 0;
                    const mrp = it.unitA?.mrp ?? it.mrp ?? 0;

                    return (
                      <tr
                        key={it.id}
                        onClick={() => loadItemIntoForm(it, true)}
                        onDoubleClick={() => loadItemIntoForm(it, false)}
                        style={{
                          borderBottom: '1px solid #000000',
                          background: isSelected ? '#EFF6FF' : '#FFFFFF',
                          cursor: 'pointer'
                        }}
                      >
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', fontWeight: 800, fontSize: '0.82rem' }}>
                          {it.name}
                        </td>
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', fontWeight: 700, fontSize: '0.82rem' }}>
                          {it.supplierName || '-'}
                        </td>
                        <td style={{ padding: '6px 8px', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 800, fontSize: '0.82rem' }}>
                          {unitName}
                        </td>
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', textAlign: 'right', fontWeight: 800, fontSize: '0.82rem' }}>
                          {basicPrice}
                        </td>
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', textAlign: 'right', fontWeight: 800, fontSize: '0.82rem' }}>
                          {salePrice}
                        </td>
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', textAlign: 'right', fontWeight: 800, fontSize: '0.82rem' }}>
                          {mrp}
                        </td>
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 900, fontSize: '0.85rem' }}>
                          {s.closingStock}
                        </td>
                        <td style={{ padding: '6px 10px', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 900, fontSize: '0.82rem', color: s.isLowStock ? '#DC2626' : '#15803D' }}>
                          {s.isLowStock ? 'YES' : ''}
                        </td>
                        <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              openItemLedger(it.id);
                            }}
                            style={{
                              background: '#E9D5FF',
                              color: '#7E22CE',
                              border: '1px solid #C084FC',
                              borderRadius: '12px',
                              padding: '2px 10px',
                              fontWeight: 900,
                              fontSize: '0.75rem',
                              cursor: 'pointer'
                            }}
                          >
                            LEADGER
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pagination Bar matching user requirement */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            background: '#FFFFFF',
            border: '2px solid #000000',
            borderTop: 'none',
            borderRadius: '0 0 6px 6px',
            flexWrap: 'wrap',
            gap: '12px',
            marginTop: '-2px'
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#374151' }}>
            Showing {startEntry} to {endEntry} of {totalEntries} entries
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              style={{
                padding: '4px 12px',
                fontWeight: 800,
                fontSize: '0.82rem',
                border: '1.5px solid #000000',
                borderRadius: '4px',
                background: currentPage <= 1 ? '#F3F4F6' : '#FFFFFF',
                cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
                color: currentPage <= 1 ? '#9CA3AF' : '#000000'
              }}
            >
              Previous
            </button>

            {pageButtons.map((btn, idx) => (
              btn === '...' ? (
                <span key={`dots-${idx}`} style={{ padding: '4px 6px', fontWeight: 800 }}>…</span>
              ) : (
                <button
                  key={`page-${btn}`}
                  type="button"
                  onClick={() => setCurrentPage(Number(btn))}
                  style={{
                    padding: '4px 10px',
                    minWidth: '32px',
                    fontWeight: 900,
                    fontSize: '0.82rem',
                    border: '1.5px solid #000000',
                    borderRadius: '4px',
                    background: currentPage === btn ? '#002B99' : '#FFFFFF',
                    color: currentPage === btn ? '#FFFFFF' : '#000000',
                    cursor: 'pointer'
                  }}
                >
                  {btn}
                </button>
              )
            ))}

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              style={{
                padding: '4px 12px',
                fontWeight: 800,
                fontSize: '0.82rem',
                border: '1.5px solid #000000',
                borderRadius: '4px',
                background: currentPage >= totalPages ? '#F3F4F6' : '#FFFFFF',
                cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                color: currentPage >= totalPages ? '#9CA3AF' : '#000000'
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Edit Mode Prompt */}
      <ConfirmDialog
        isOpen={isEditPromptOpen}
        onClose={() => setIsEditPromptOpen(false)}
        onConfirm={() => {
          setIsViewOnly(false);
          setIsEditPromptOpen(false);
          showToast('Edit mode enabled', 'info');
        }}
        title="Enable Edit Mode?"
        message="Would you like to edit this item record?"
        confirmText="Yes, Edit"
        cancelText="Keep View Only"
      />

      {/* Save Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isSaveConfirmOpen}
        onClose={() => setIsSaveConfirmOpen(false)}
        onConfirm={executeSaveItem}
        title={selectedItemId ? 'Confirm Update Item?' : 'Confirm Create Item?'}
        message={
          selectedItemId
            ? `Are you sure you want to update "${name.trim().toUpperCase()}"?`
            : `Are you sure you want to create new item "${name.trim().toUpperCase()}"?`
        }
        confirmText={selectedItemId ? 'Yes, Update' : 'Yes, Create'}
        cancelText="No"
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        onClose={() => setDeleteDialog({ isOpen: false, id: '', name: '' })}
        onConfirm={confirmDelete}
        title="Delete Item"
        message={`Are you sure you want to delete item "${deleteDialog.name}"?`}
      />

      {/* Excel Bulk Import Modal */}
      <ExcelImportModal
        isOpen={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)}
      />
    </div>
  );
};
