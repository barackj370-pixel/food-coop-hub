import React, { useState, useMemo } from 'react';
import { SaleRecord, AgentIdentity, ProduceListing, SystemRole } from '../types';
import html2pdf from 'html2pdf.js';
import { 
  FileText, 
  Download, 
  Printer, 
  Calendar, 
  TrendingUp, 
  Users, 
  Tractor, 
  CheckCircle, 
  ShieldCheck, 
  MapPin, 
  Layers,
  DollarSign,
  ClipboardList
} from 'lucide-react';

interface ManagementReportProps {
  records: SaleRecord[];
  farmFormsData: any[];
  users: AgentIdentity[];
  produceListings: ProduceListing[];
  dynamicClusters: string[];
  agentIdentity: AgentIdentity | null;
}

const ManagementReport: React.FC<ManagementReportProps> = ({
  records,
  farmFormsData,
  users,
  produceListings,
  dynamicClusters,
  agentIdentity
}) => {
  // Timeframe filter: Default to 6 months (180 days)
  const [timeRange, setTimeRange] = useState<'6m' | '3m' | '12m' | 'all'>('6m');
  const [selectedCluster, setSelectedCluster] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<'summary' | 'sales' | 'solidarity' | 'weekly' | 'homesteads'>('summary');

  // Compute cutoff date based on timeRange
  const cutoffDate = useMemo(() => {
    const d = new Date();
    if (timeRange === '6m') {
      d.setMonth(d.getMonth() - 6);
    } else if (timeRange === '3m') {
      d.setMonth(d.getMonth() - 3);
    } else if (timeRange === '12m') {
      d.setFullYear(d.getFullYear() - 1);
    } else {
      return new Date(2020, 0, 1); // all time
    }
    return d;
  }, [timeRange]);

  // Filtered Sales Records
  const filteredSales = useMemo(() => {
    return records.filter(r => {
      const rDate = new Date(r.date || r.createdAt || 0);
      if (rDate < cutoffDate) return false;
      if (selectedCluster !== 'ALL' && (r.cluster || 'Unassigned') !== selectedCluster) return false;
      return true;
    });
  }, [records, cutoffDate, selectedCluster]);

  // Filtered Farm Forms & Activities
  const filteredForms = useMemo(() => {
    return farmFormsData.filter(f => {
      const fDate = new Date(f.submittedAt || f.date || 0);
      if (fDate < cutoffDate) return false;
      if (selectedCluster !== 'ALL' && (f.foodCoop || f.cluster || f.agentCluster || 'Unassigned') !== selectedCluster) return false;
      return true;
    });
  }, [farmFormsData, cutoffDate, selectedCluster]);

  // Categorize forms
  const solidarityRecords = useMemo(() => {
    return filteredForms.filter(f => {
      const type = (f.formType || '').toLowerCase();
      return type.includes('solidarity') || type.includes('men');
    });
  }, [filteredForms]);

  const weeklyRecords = useMemo(() => {
    return filteredForms.filter(f => {
      const type = (f.formType || '').toLowerCase();
      return type.includes('weekly') || type.includes('activity');
    });
  }, [filteredForms]);

  const homesteadRecords = useMemo(() => {
    return filteredForms.filter(f => {
      const type = (f.formType || '').toLowerCase();
      return type.includes('homestead') || type.includes('baseline');
    });
  }, [filteredForms]);

  // Metrics Summary
  const metrics = useMemo(() => {
    const totalSalesVol = filteredSales.reduce((acc, r) => acc + Number(r.totalSale || 0), 0);
    const totalCommission = filteredSales.reduce((acc, r) => acc + Number(r.coopProfit || 0), 0);
    const totalSolidarityCount = solidarityRecords.length;
    const totalParticipants = solidarityRecords.reduce((acc, s) => {
      const pCount = Number(s.totalParticipants || (s.participants ? String(s.participants).split('\n').length : 0));
      return acc + (isNaN(pCount) ? 0 : pCount);
    }, 0);
    const totalWeeklyCount = weeklyRecords.length;
    const totalHomesteadsCount = homesteadRecords.length;

    return {
      totalSalesVol,
      totalCommission,
      totalSolidarityCount,
      totalParticipants,
      totalWeeklyCount,
      totalHomesteadsCount,
      activeCoopsCount: new Set([
        ...filteredSales.map(r => r.cluster),
        ...filteredForms.map(f => f.foodCoop || f.cluster)
      ].filter(Boolean)).size
    };
  }, [filteredSales, solidarityRecords, weeklyRecords, homesteadRecords]);

  // Download PDF Report
  const handleDownloadPDF = () => {
    const element = document.getElementById('management-report-container');
    if (!element) return;

    const opt = {
      margin: 10,
      filename: `KPL_6_Month_Management_Report_${timeRange.toUpperCase()}_${new Date().toISOString().split('T')[0]}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    html2pdf().from(element).set(opt).save();
  };

  // Download CSV Export
  const handleDownloadCSV = () => {
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "KPL 6-MONTH AGROECOLOGICAL CROP CALENDAR & INTELLIGENCE REPORT\n";
    csvContent += `Generated: ${new Date().toLocaleDateString()} | Timeframe: Past ${timeRange}\n\n`;

    csvContent += "--- EXECUTIVE SUMMARY ---\n";
    csvContent += `Total Sales Volume (KSh),${metrics.totalSalesVol}\n`;
    csvContent += `Total Coop Commission (KSh),${metrics.totalCommission}\n`;
    csvContent += `Labour Solidarity Sessions,${metrics.totalSolidarityCount}\n`;
    csvContent += `Total Solidarity Participants,${metrics.totalParticipants}\n`;
    csvContent += `Weekly Farm Activity Logs,${metrics.totalWeeklyCount}\n`;
    csvContent += `Registered Homesteads,${metrics.totalHomesteadsCount}\n\n`;

    csvContent += "--- SALES & TRADE LEDGER ---\n";
    csvContent += "ID,Date,Food Coop,Commodity,Units Sold,Unit Price (KSh),Total Sale (KSh),Commission (KSh),Status\n";
    filteredSales.forEach(r => {
      csvContent += `"${r.id}","${r.date}","${r.cluster || 'N/A'}","${r.cropType || 'Aggregate'}","${r.unitsSold}","${r.unitPrice}","${r.totalSale}","${r.coopProfit}","${r.status}"\n`;
    });

    csvContent += "\n--- LABOUR SOLIDARITY RECORDS ---\n";
    csvContent += "ID,Date,Food Coop,Agent Name,Homestead Visited,Total Participants,Work Done\n";
    solidarityRecords.forEach(s => {
      csvContent += `"${s.id || ''}","${s.date || s.submittedAt || ''}","${s.foodCoop || s.cluster || 'N/A'}","${s.agentName || ''}","${s.homesteadVisitedName || s.homesteadOwnerName || ''}","${s.totalParticipants || '0'}","${Array.isArray(s.workDone) ? s.workDone.join(';') : (s.workDone || '')}"\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `KPL_Management_Report_${timeRange}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Top Action Bar */}
      <div className="bg-white rounded-[2rem] border border-slate-200/90 p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black uppercase tracking-widest border border-emerald-200">
              Executive Management Report
            </span>
            <span className="text-slate-400 text-xs font-bold">· Director &amp; System Developer View</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
            6-Month Agroecological &amp; Trade Performance
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Comprehensive audit of sales, labour solidarity records, weekly farm activities, and registered homesteads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl">
            {[
              { id: '6m', label: 'Past 6 Months' },
              { id: '3m', label: 'Past 3 Months' },
              { id: '12m', label: 'Past Year' },
              { id: 'all', label: 'All Time' }
            ].map(tr => (
              <button
                key={tr.id}
                type="button"
                onClick={() => setTimeRange(tr.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
                  timeRange === tr.id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {tr.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadCSV}
            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-colors flex items-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-colors flex items-center gap-2 shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* REPORT CONTENT CONTAINER FOR PDF EXPORT */}
      <div id="management-report-container" className="space-y-8 bg-slate-50 p-2 sm:p-4 rounded-3xl">
        {/* Printable Header Banner */}
        <div className="bg-slate-950 text-white p-8 rounded-[2rem] shadow-xl relative overflow-hidden">
          <div className="absolute right-0 bottom-0 opacity-10 p-8 pointer-events-none">
            <FileText className="w-48 h-48" />
          </div>
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h1 className="text-xl font-black tracking-tight uppercase">Kenyan Peasants League (KPL)</h1>
                <p className="text-xs text-emerald-400 font-semibold mt-0.5">Agroecological Crop Calendar &amp; Food Sovereignty Intelligence</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400 font-medium">Report Period: <span className="text-white font-bold uppercase">{timeRange}</span></p>
                <p className="text-xs text-slate-400 font-medium mt-0.5">Generated: {new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
            </div>

            {/* Executive KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-2">
              <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/10">
                <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">Total Sales</p>
                <p className="text-lg sm:text-xl font-black text-white mt-1 tabular-nums">KSh {metrics.totalSalesVol.toLocaleString()}</p>
              </div>
              <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/10">
                <p className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">Commission (10%)</p>
                <p className="text-lg sm:text-xl font-black text-emerald-400 mt-1 tabular-nums">KSh {metrics.totalCommission.toLocaleString()}</p>
              </div>
              <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/10">
                <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">Solidarity Logs</p>
                <p className="text-lg sm:text-xl font-black text-white mt-1 tabular-nums">{metrics.totalSolidarityCount}</p>
              </div>
              <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/10">
                <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">Participants</p>
                <p className="text-lg sm:text-xl font-black text-white mt-1 tabular-nums">{metrics.totalParticipants}</p>
              </div>
              <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/10">
                <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">Weekly Activities</p>
                <p className="text-lg sm:text-xl font-black text-white mt-1 tabular-nums">{metrics.totalWeeklyCount}</p>
              </div>
              <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/10">
                <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">Homesteads Reg.</p>
                <p className="text-lg sm:text-xl font-black text-white mt-1 tabular-nums">{metrics.totalHomesteadsCount}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex items-center gap-1.5 bg-white p-2 rounded-2xl border border-slate-200 overflow-x-auto">
          {[
            { id: 'summary' as const, label: 'Executive Summary & Food Coops' },
            { id: 'sales' as const, label: `Sales Ledger (${filteredSales.length})` },
            { id: 'solidarity' as const, label: `Labour Solidarity (${solidarityRecords.length})` },
            { id: 'weekly' as const, label: `Weekly Activities (${weeklyRecords.length})` },
            { id: 'homesteads' as const, label: `Registered Homesteads (${homesteadRecords.length})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === tab.id ? 'bg-slate-950 text-white shadow-sm' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: EXECUTIVE SUMMARY & FOOD COOPS */}
        {activeTab === 'summary' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Food Coop Performance Table */}
              <div className="bg-white p-7 rounded-[2rem] border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-base font-black text-slate-950 tracking-tight">Food Coop Performance &amp; Commission</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase">
                        <th className="pb-3">Food Coop</th>
                        <th className="pb-3 text-right">Volume (KSh)</th>
                        <th className="pb-3 text-right">Commission</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dynamicClusters.map(cluster => {
                        const coopSales = filteredSales.filter(r => (r.cluster || 'Unassigned') === cluster);
                        const vol = coopSales.reduce((a, b) => a + Number(b.totalSale || 0), 0);
                        const comm = coopSales.reduce((a, b) => a + Number(b.coopProfit || 0), 0);
                        if (vol === 0 && comm === 0) return null;
                        return (
                          <tr key={cluster} className="hover:bg-slate-50">
                            <td className="py-3 font-bold text-slate-900 uppercase">{cluster}</td>
                            <td className="py-3 text-right font-bold text-slate-900 tabular-nums">KSh {vol.toLocaleString()}</td>
                            <td className="py-3 text-right font-bold text-emerald-600 tabular-nums">KSh {comm.toLocaleString()}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Overview & Core Principles */}
              <div className="bg-white p-7 rounded-[2rem] border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-black text-slate-950 tracking-tight mb-2">Agroecological Impact &amp; Sovereignty</h3>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    This 6-month management report reflects community-led food systems across Kenyan food cooperatives. Data integrates transparent farmer-to-consumer sales, mutual labour solidarity building (Form A), weekly farm activity tracking, and household baseline registrations.
                  </p>
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800">
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Low external input farming &amp; seed sovereignty prioritized</span>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800">
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>GPS-verified farm homesteads for transparent local provenance</span>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800">
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>10% + 1 cooperative commission model supporting farmer autonomy</span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-medium">
                  <span>Authorised Portal: Director &amp; System Developer</span>
                  <span>KPL v1.2</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SALES LEDGER */}
        {activeTab === 'sales' && (
          <div className="bg-white p-7 rounded-[2rem] border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-950 tracking-tight">Sales &amp; Trade Ledger ({filteredSales.length} entries)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase">
                    <th className="pb-3">Date</th>
                    <th className="pb-3">Food Coop</th>
                    <th className="pb-3">Commodity</th>
                    <th className="pb-3">Quantity</th>
                    <th className="pb-3 text-right">Total (KSh)</th>
                    <th className="pb-3 text-right">Commission</th>
                    <th className="pb-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSales.map(r => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3.5 text-slate-500 font-medium">{r.date}</td>
                      <td className="py-3.5 font-bold text-slate-900 uppercase">{r.cluster || 'N/A'}</td>
                      <td className="py-3.5 font-bold text-emerald-700">{r.cropType || 'Aggregate Sales'}</td>
                      <td className="py-3.5 text-slate-700">{r.unitsSold} {r.unitType}</td>
                      <td className="py-3.5 text-right font-black text-slate-950 tabular-nums">KSh {Number(r.totalSale || 0).toLocaleString()}</td>
                      <td className="py-3.5 text-right font-bold text-emerald-600 tabular-nums">KSh {Number(r.coopProfit || 0).toLocaleString()}</td>
                      <td className="py-3.5 text-center">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredSales.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                        No sales records found for this timeframe.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: LABOUR SOLIDARITY RECORDS */}
        {activeTab === 'solidarity' && (
          <div className="bg-white p-7 rounded-[2rem] border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-950 tracking-tight">Labour Solidarity Records (Form A) ({solidarityRecords.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase">
                    <th className="pb-3">Date</th>
                    <th className="pb-3">Food Coop</th>
                    <th className="pb-3">Agent</th>
                    <th className="pb-3">Homestead Visited</th>
                    <th className="pb-3">Participants</th>
                    <th className="pb-3">Work Performed</th>
                    <th className="pb-3 text-center">GPS Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {solidarityRecords.map((s, idx) => (
                    <tr key={s.id || idx} className="hover:bg-slate-50">
                      <td className="py-3.5 text-slate-500 font-medium">{s.date || (s.submittedAt ? s.submittedAt.split('T')[0] : 'N/A')}</td>
                      <td className="py-3.5 font-bold text-slate-900 uppercase">{s.foodCoop || s.cluster || 'N/A'}</td>
                      <td className="py-3.5 font-bold text-slate-800">{s.agentName || 'Agent'}</td>
                      <td className="py-3.5 text-slate-700 font-semibold">{s.homesteadVisitedName || s.homesteadOwnerName || 'Homestead'}</td>
                      <td className="py-3.5 font-bold text-emerald-700">{s.totalParticipants || (Array.isArray(s.participants) ? s.participants.length : '1+')} members</td>
                      <td className="py-3.5 text-slate-600 max-w-xs truncate">
                        {Array.isArray(s.workDone) ? s.workDone.join(', ') : (s.workDone || s.otherWork || 'Farm labour')}
                      </td>
                      <td className="py-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.gpsVerificationStatus === 'GPS Verified' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {s.gpsVerificationStatus || 'Verified'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {solidarityRecords.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                        No labour solidarity records found for this timeframe.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: WEEKLY ACTIVITIES */}
        {activeTab === 'weekly' && (
          <div className="bg-white p-7 rounded-[2rem] border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-950 tracking-tight">Weekly Farm Activity Logs ({weeklyRecords.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase">
                    <th className="pb-3">Date</th>
                    <th className="pb-3">Food Coop</th>
                    <th className="pb-3">Activity Summary</th>
                    <th className="pb-3">Logged By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {weeklyRecords.map((w, idx) => (
                    <tr key={w.id || idx} className="hover:bg-slate-50">
                      <td className="py-3.5 text-slate-500 font-medium">{w.date || (w.submittedAt ? w.submittedAt.split('T')[0] : 'N/A')}</td>
                      <td className="py-3.5 font-bold text-slate-900 uppercase">{w.foodCoop || w.cluster || 'N/A'}</td>
                      <td className="py-3.5 text-slate-800 font-medium">{w.activitySummary || w.notes || w.title || 'Weekly farm operations logged'}</td>
                      <td className="py-3.5 text-slate-600">{w.agentName || w.farmerName || 'Member'}</td>
                    </tr>
                  ))}
                  {weeklyRecords.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400 font-medium">
                        No weekly farm activity logs found for this timeframe.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: REGISTERED HOMESTEADS */}
        {activeTab === 'homesteads' && (
          <div className="bg-white p-7 rounded-[2rem] border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-950 tracking-tight">Registered Homesteads &amp; Baselines ({homesteadRecords.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase">
                    <th className="pb-3">Registration Date</th>
                    <th className="pb-3">Food Coop</th>
                    <th className="pb-3">Homestead / Farm Name</th>
                    <th className="pb-3">Farmer Name</th>
                    <th className="pb-3">Contact</th>
                    <th className="pb-3 text-right">Size (Acres)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {homesteadRecords.map((h, idx) => (
                    <tr key={h.id || idx} className="hover:bg-slate-50">
                      <td className="py-3.5 text-slate-500 font-medium">{h.date || h.verified_at?.split('T')[0] || (h.submittedAt ? h.submittedAt.split('T')[0] : 'N/A')}</td>
                      <td className="py-3.5 font-bold text-slate-900 uppercase">{h.cluster || h.foodCoop || 'N/A'}</td>
                      <td className="py-3.5 font-bold text-emerald-800">{h.farmName || h.homesteadName || 'Homestead'}</td>
                      <td className="py-3.5 text-slate-800 font-semibold">{h.farmerName || h.name || 'Member'}</td>
                      <td className="py-3.5 text-slate-600 font-mono">{h.farmerPhone || h.phone || 'N/A'}</td>
                      <td className="py-3.5 text-right font-bold text-slate-950">{h.sizeInAcres || h.size_in_acres || '1.0'} acres</td>
                    </tr>
                  ))}
                  {homesteadRecords.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                        No registered homestead records found for this timeframe.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ManagementReport;
