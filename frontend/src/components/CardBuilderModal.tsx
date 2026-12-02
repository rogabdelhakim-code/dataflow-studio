import React, { useState } from 'react';
import {
  X, Plus, BarChart3, PieChart, TrendingUp, Activity,
  Calculator, Table, Layers, Palette, Check
} from 'lucide-react';
import { useI18n } from '../i18n/i18nContext';

interface CardBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddCard: (card: any) => void;
  availableColumns: any[];
}

export const CardBuilderModal: React.FC<CardBuilderModalProps> = ({
  isOpen,
  onClose,
  onAddCard,
  availableColumns
}) => {
  const { language } = useI18n();

  const [title, setTitle] = useState<string>('Custom Analytics Metric');
  const [cardType, setCardType] = useState<string>('bar');
  const [dimensionCol, setDimensionCol] = useState<string>('');
  const [measureCol, setMeasureCol] = useState<string>('');
  const [aggregation, setAggregation] = useState<string>('sum');
  const [width, setWidth] = useState<'half' | 'third' | 'full'>('half');
  const [colorTheme, setColorTheme] = useState<string>('from-blue-600 to-indigo-500');

  React.useEffect(() => {
    if (availableColumns.length > 0) {
      const colNames = availableColumns.map(c => c.name);
      if (!dimensionCol || !colNames.includes(dimensionCol)) {
        const cat = availableColumns.find(c => ['char', 'text', 'string'].some(t => c.data_type?.toLowerCase().includes(t))) || availableColumns[0];
        setDimensionCol(cardType === 'kpi' ? '' : cat.name);
      }
      if (!measureCol || (measureCol !== '*' && !colNames.includes(measureCol))) {
        const num = availableColumns.find(c => ['int', 'float', 'numeric', 'double', 'decimal', 'real'].some(t => c.data_type?.toLowerCase().includes(t)));
        setMeasureCol(num ? num.name : '*');
        if (!num) setAggregation('count');
      }
    }
  }, [availableColumns, cardType]);

  if (!isOpen) return null;

  const handleSave = () => {
    const effectiveMeasure = measureCol || '*';
    const effectiveDim = cardType === 'kpi' ? '' : dimensionCol;
    const newCard = {
      id: `card-${Date.now()}`,
      title: title.trim() || `${aggregation.toUpperCase()}(${effectiveMeasure})`,
      type: cardType === 'kpi' ? 'kpi' : 'chart',
      chartType: cardType,
      dimension: effectiveDim,
      measure: effectiveMeasure,
      aggregation,
      width,
      color: colorTheme,
      value: cardType === 'kpi' ? '...' : undefined,
      data: [],
      subtitle: effectiveDim
        ? `${aggregation.toUpperCase()}(${effectiveMeasure}) by ${effectiveDim}`
        : `${aggregation.toUpperCase()}(${effectiveMeasure})`
    };
    onAddCard(newCard);
    onClose();
  };

  const chartTypes = [
    { id: 'kpi', label: 'KPI Card', icon: Activity },
    { id: 'bar', label: 'Bar Chart', icon: BarChart3 },
    { id: 'stacked_bar', label: 'Stacked Bar', icon: Layers },
    { id: 'line', label: 'Line Chart', icon: TrendingUp },
    { id: 'area', label: 'Area Chart', icon: Activity },
    { id: 'pie', label: 'Pie Chart', icon: PieChart },
    { id: 'donut', label: 'Donut Chart', icon: PieChart },
    { id: 'scatter', label: 'Scatter Plot', icon: Activity },
    { id: 'table', label: 'Data Table', icon: Table }
  ];

  const colorThemes = [
    { id: 'from-blue-600 to-indigo-500', label: 'Ocean Blue', bg: 'bg-blue-600' },
    { id: 'from-emerald-600 to-teal-500', label: 'Emerald Green', bg: 'bg-emerald-600' },
    { id: 'from-purple-600 to-pink-500', label: 'Purple Orchid', bg: 'bg-purple-600' },
    { id: 'from-amber-600 to-orange-500', label: 'Amber Sun', bg: 'bg-amber-600' },
    { id: 'from-rose-600 to-red-500', label: 'Rose Red', bg: 'bg-rose-600' }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6 animate-fadeIn">
      <div className="bg-[#0f172a] border border-slate-700/80 rounded-2xl w-full max-w-xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Plus className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-white">
              {language === 'fr' ? 'Ajouter une Carte au Tableau de Bord' : 'Add Dashboard Card'}
            </h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fr' ? 'Titre de la Carte' : 'Card Title'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              placeholder="e.g. Monthly Revenue by Region"
            />
          </div>

          {/* Type Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fr' ? 'Type de Visualisation' : 'Visualization Type'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {chartTypes.map(ct => {
                const Icon = ct.icon;
                const active = cardType === ct.id;
                return (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => setCardType(ct.id)}
                    className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-blue-600/20 border-blue-500 text-blue-400'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-850'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{ct.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dimension & Measure Selectors */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {language === 'fr' ? 'Dimension (Axe X)' : 'Dimension (Group By)'}
              </label>
              <select
                value={cardType === 'kpi' ? '' : dimensionCol}
                disabled={cardType === 'kpi'}
                onChange={(e) => setDimensionCol(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
              >
                {cardType === 'kpi' && <option value="">(Overall Single Value)</option>}
                {availableColumns.map(c => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {language === 'fr' ? 'Mesure (Valeur)' : 'Measure (Value)'}
              </label>
              <select
                value={measureCol}
                onChange={(e) => setMeasureCol(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="*">* (All Rows / Count)</option>
                {availableColumns.map(c => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Aggregation & Width */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {language === 'fr' ? 'Agrégation' : 'Aggregation'}
              </label>
              <select
                value={aggregation}
                onChange={(e) => setAggregation(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-emerald-400 font-bold focus:outline-none"
              >
                <option value="sum">SUM</option>
                <option value="count">COUNT</option>
                <option value="count_distinct">COUNT DISTINCT</option>
                <option value="avg">AVERAGE</option>
                <option value="max">MAX</option>
                <option value="min">MIN</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                {language === 'fr' ? 'Largeur de la Carte' : 'Card Width'}
              </label>
              <select
                value={width}
                onChange={(e: any) => setWidth(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
              >
                <option value="third">1/3 Width (Compact)</option>
                <option value="half">1/2 Width (Medium)</option>
                <option value="full">Full Width (Expanded)</option>
              </select>
            </div>
          </div>

          {/* Color Palette */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fr' ? 'Thème de Couleur' : 'Accent Theme'}
            </label>
            <div className="flex items-center gap-2">
              {colorThemes.map(ct => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => setColorTheme(ct.id)}
                  className={`w-7 h-7 rounded-full ${ct.bg} flex items-center justify-center transition cursor-pointer ${
                    colorTheme === ct.id ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {colorTheme === ct.id && <Check className="w-3.5 h-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-900/80 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
          >
            {language === 'fr' ? 'Annuler' : 'Cancel'}
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-500/20 cursor-pointer"
          >
            {language === 'fr' ? 'Ajouter au Tableau' : 'Add to Dashboard'}
          </button>
        </div>
      </div>
    </div>
  );
};
