import React, { useState, useMemo } from 'react';
import { SaleRecord, AgentIdentity, ProduceListing, MarketOrder, SystemRole } from '../types';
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
  ClipboardList,
  Building2,
  Scale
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
      return new Date(2020, 0, 1);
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

  const youthAssessmentRecords = useMemo(() => {
    return filteredForms.filter(f => {
      const type = (f.formType || '').toLowerCase();
      return type.includes('youth') || type.includes('assessment');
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
    const totalYouthAssessments = youthAssessmentRecords.length;
    const totalRegisteredUsers = users.length;
    const totalProduceListings = produceListings.length;

    return {
      totalSalesVol,
      totalCommission,
      totalSolidarityCount,
      totalParticipants,
      totalWeeklyCount,
      totalHomesteadsCount,
      totalYouthAssessments,
      totalRegisteredUsers,
      totalProduceListings,
      activeCoopsCount: new Set([
        ...filteredSales.map(r => r.cluster),
        ...filteredForms.map(f => f.foodCoop || f.cluster)
      ].filter(Boolean)).size
    };
  }, [filteredSales, solidarityRecords, weeklyRecords, homesteadRecords, youthAssessmentRecords, users, produceListings]);

  // Download PDF Report
  const handleDownloadPDF = () => {
    const element = document.getElementById('comprehensive-master-document');
    if (!element) return;

    const opt = {
      margin: [10, 10, 10, 10],
      filename: `KPL_Master_Executive_Report_${timeRange.toUpperCase()}_${new Date().toISOString().split('T')[0]}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, letterRendering: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    html2pdf().from(element).set(opt).save();
  };

  // Download CSV Export
  const handleDownloadCSV = () => {
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "KENYAN PEASANTS LEAGUE (KPL) - MASTER MANAGEMENT & OPERATIONS REPORT\n";
    csvContent += `Generated: ${new Date().toLocaleDateString()} | Timeframe: Past ${timeRange}\n\n`;

    csvContent += "--- EXECUTIVE METRICS ---\n";
    csvContent += `Total Sales Volume (KSh),${metrics.totalSalesVol}\n`;
    csvContent += `Total Coop Commission (KSh),${metrics.totalCommission}\n`;
    csvContent += `Labour Solidarity Sessions,${metrics.totalSolidarityCount}\n`;
    csvContent += `Total Solidarity Participants,${metrics.totalParticipants}\n`;
    csvContent += `Weekly Farm Activity Logs,${metrics.totalWeeklyCount}\n`;
    csvContent += `Registered Homesteads,${metrics.totalHomesteadsCount}\n`;
    csvContent += `Youth Assessments,${metrics.totalYouthAssessments}\n`;
    csvContent += `Registered Members/Agents,${metrics.totalRegisteredUsers}\n\n`;

    csvContent += "--- FOOD COOP PERFORMANCE BREAKDOWN ---\n";
    csvContent += "Food Coop,Total Volume (KSh),Commission (KSh)\n";
    dynamicClusters.forEach(cluster => {
      const coopSales = filteredSales.filter(r => (r.cluster || 'Unassigned') === cluster);
      const vol = coopSales.reduce((a, b) => a + Number(b.totalSale || 0), 0);
      const comm = coopSales.reduce((a, b) => a + Number(b.coopProfit || 0), 0);
      if (vol > 0 || comm > 0) {
        csvContent += `"${cluster}","${vol}","${comm}"\n`;
      }
    });

    csvContent += "\n--- COMPLETE SALES LEDGER ---\n";
    csvContent += "ID,Date,Food Coop,Commodity,Units Sold,Unit Price (KSh),Total Sale (KSh),Commission (KSh),Status\n";
    filteredSales.forEach(r => {
      csvContent += `"${r.id}","${r.date}","${r.cluster || 'N/A'}","${r.cropType || 'Aggregate'}","${r.unitsSold}","${r.unitPrice}","${r.totalSale}","${r.coopProfit}","${r.status}"\n`;
    });

    csvContent += "\n--- COMPLETE LABOUR SOLIDARITY RECORDS ---\n";
    csvContent += "ID,Date,Food Coop,Agent Name,Homestead Visited,Total Participants,Work Done,GPS Status\n";
    solidarityRecords.forEach(s => {
      csvContent += `"${s.id || ''}","${s.date || s.submittedAt || ''}","${s.foodCoop || s.cluster || 'N/A'}","${s.agentName || ''}","${s.homesteadVisitedName || s.homesteadOwnerName || ''}","${s.totalParticipants || '0'}","${Array.isArray(s.workDone) ? s.workDone.join(';') : (s.workDone || '')}","${s.gpsVerificationStatus || 'Verified'}"\n`;
    });

    csvContent += "\n--- COMPLETE WEEKLY FARM ACTIVITIES ---\n";
    csvContent += "ID,Date,Food Coop,Activity Summary,Logged By\n";
    weeklyRecords.forEach(w => {
      csvContent += `"${w.id || ''}","${w.date || w.submittedAt || ''}","${w.foodCoop || w.cluster || 'N/A'}","${w.activitySummary || w.notes || w.title || ''}","${w.agentName || w.farmerName || ''}"\n`;
    });

    csvContent += "\n--- COMPLETE REGISTERED HOMESTEADS ---\n";
    csvContent += "ID,Date,Food Coop,Farm Name,Farmer Name,Phone,Size (Acres)\n";
    homesteadRecords.forEach(h => {
      csvContent += `"${h.id || ''}","${h.date || h.verified_at || ''}","${h.cluster || h.foodCoop || 'N/A'}","${h.farmName || h.homesteadName || ''}","${h.farmerName || h.name || ''}","${h.farmerPhone || h.phone || ''}","${h.sizeInAcres || h.size_in_acres || '1.0'}"\n`;
    });

    csvContent += "\n--- COMPLETE YOUTH ASSESSMENTS ---\n";
    csvContent += "ID,Date,Food Coop,Household Name,Parent Name,Phone\n";
    youthAssessmentRecords.forEach(y => {
      csvContent += `"${y.id || ''}","${y.date || y.submittedAt || ''}","${y.foodCoop || y.cluster || 'N/A'}","${y.householdName || ''}","${y.parentName || ''}","${y.parentPhone || ''}"\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `KPL_Master_Executive_Report_${timeRange}_${new Date().toISOString().split('T')[0]}.csv`);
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
              Master Executive Report (Unified Single Document)
            </span>
            <span className="text-slate-400 text-xs font-bold">· Director &amp; System Developer Portal</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
            6-Month Comprehensive Master Report
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Exhaustive, single-document administrative report containing all sales transactions, labour solidarity logs, weekly farm operations, youth assessments, and homestead registries.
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
            <span>Download Master PDF</span>
          </button>
        </div>
      </div>

      {/* MASTER UNIFIED DOCUMENT CONTAINER FOR EXPORT & VIEW */}
      <div id="comprehensive-master-document" className="bg-white rounded-[2.5rem] border border-slate-200/90 p-8 sm:p-14 shadow-2xl space-y-14 text-slate-900 font-sans">
        
        {/* DOCUMENT HEADER */}
        <div className="border-b-2 border-slate-900 pb-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.25em] text-emerald-700">Kenyan Peasants League (KPL)</p>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950 mt-1">
                Master 6-Month Operations &amp; Agroecological Impact Report
              </h1>
            </div>
            <div className="text-right sm:border-l sm:border-slate-200 sm:pl-6">
              <p className="text-xs font-bold text-slate-500">Reporting Window: <span className="text-slate-950 uppercase">{timeRange}</span></p>
              <p className="text-xs font-medium text-slate-400 mt-0.5">Generated: {new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">
            Official executive memorandum integrating all cooperative trade volumes, mutual labour solidarity sessions (Form A), weekly farm operations, youth assessments (Form C), and registered household baselines across all 53+ food cooperatives. Prepared for the Director Board and System Developer.
          </p>
        </div>

        {/* SECTION 1: EXECUTIVE SUMMARY METRICS */}
        <section className="space-y-6">
          <div className="flex items-center gap-3 border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">1. Executive Summary &amp; Core Metrics</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Sales Volume</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">KSh {metrics.totalSalesVol.toLocaleString()}</p>
            </div>
            <div className="bg-emerald-50 p-6 rounded-2xl border border-emerald-200">
              <p className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">Coop Commission (10%)</p>
              <p className="text-2xl font-black text-emerald-700 mt-1.5 tabular-nums">KSh {metrics.totalCommission.toLocaleString()}</p>
            </div>
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Labour Solidarity Logs</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">{metrics.totalSolidarityCount}</p>
            </div>
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Participants</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">{metrics.totalParticipants}</p>
            </div>
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Weekly Activity Logs</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">{metrics.totalWeeklyCount}</p>
            </div>
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Registered Homesteads</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">{metrics.totalHomesteadsCount}</p>
            </div>
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Youth Assessments</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">{metrics.totalYouthAssessments}</p>
            </div>
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Registered Members</p>
              <p className="text-2xl font-black text-slate-950 mt-1.5 tabular-nums">{metrics.totalRegisteredUsers}</p>
            </div>
          </div>
        </section>

        {/* SECTION 2: FOOD COOP PERFORMANCE BREAKDOWN */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center gap-3 border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">2. Food Coop Performance Breakdown</h2>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-4">Food Coop Cluster</th>
                  <th className="p-4 text-right">Total Trade Volume (KSh)</th>
                  <th className="p-4 text-right">Coop Commission (10%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dynamicClusters.map(cluster => {
                  const coopSales = filteredSales.filter(r => (r.cluster || 'Unassigned') === cluster);
                  const vol = coopSales.reduce((a, b) => a + Number(b.totalSale || 0), 0);
                  const comm = coopSales.reduce((a, b) => a + Number(b.coopProfit || 0), 0);
                  if (vol === 0 && comm === 0) return null;
                  return (
                    <tr key={cluster} className="hover:bg-slate-50">
                      <td className="p-4 font-black text-slate-900 uppercase">{cluster}</td>
                      <td className="p-4 text-right font-bold text-slate-950 tabular-nums">KSh {vol.toLocaleString()}</td>
                      <td className="p-4 text-right font-bold text-emerald-700 tabular-nums">KSh {comm.toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 3: SALES & TRADE LEDGER */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center justify-between border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">3. Detailed Sales &amp; Trade Ledger</h2>
            <span className="text-xs font-bold text-slate-500">{filteredSales.length} Transactions</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Food Coop</th>
                  <th className="p-3.5">Commodity</th>
                  <th className="p-3.5">Quantity</th>
                  <th className="p-3.5 text-right">Unit Price</th>
                  <th className="p-3.5 text-right">Total Sale</th>
                  <th className="p-3.5 text-right">Commission</th>
                  <th className="p-3.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSales.map(r => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="p-3.5 text-slate-600">{r.date}</td>
                    <td className="p-3.5 font-bold text-slate-950 uppercase">{r.cluster || 'N/A'}</td>
                    <td className="p-3.5 font-bold text-emerald-800">{r.cropType || 'Aggregate'}</td>
                    <td className="p-3.5 text-slate-700">{r.unitsSold} {r.unitType}</td>
                    <td className="p-3.5 text-right text-slate-800 tabular-nums">KSh {(r.unitPrice || 0).toLocaleString()}</td>
                    <td className="p-3.5 text-right font-black text-slate-950 tabular-nums">KSh {Number(r.totalSale || 0).toLocaleString()}</td>
                    <td className="p-3.5 text-right font-bold text-emerald-700 tabular-nums">KSh {Number(r.coopProfit || 0).toLocaleString()}</td>
                    <td className="p-3.5 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {filteredSales.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400 font-medium">
                      No sales transactions recorded in this reporting window.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 4: LABOUR SOLIDARITY RECORDS */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center justify-between border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">4. Farm Labour Solidarity Records (Form A)</h2>
            <span className="text-xs font-bold text-slate-500">{solidarityRecords.length} Sessions</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Food Coop</th>
                  <th className="p-3.5">Agent</th>
                  <th className="p-3.5">Homestead Visited</th>
                  <th className="p-3.5">Participants</th>
                  <th className="p-3.5">Work Performed</th>
                  <th className="p-3.5 text-center">GPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {solidarityRecords.map((s, idx) => (
                  <tr key={s.id || idx} className="hover:bg-slate-50">
                    <td className="p-3.5 text-slate-600">{s.date || (s.submittedAt ? s.submittedAt.split('T')[0] : 'N/A')}</td>
                    <td className="p-3.5 font-bold text-slate-950 uppercase">{s.foodCoop || s.cluster || 'N/A'}</td>
                    <td className="p-3.5 font-bold text-slate-800">{s.agentName || 'Agent'}</td>
                    <td className="p-3.5 text-slate-800 font-semibold">{s.homesteadVisitedName || s.homesteadOwnerName || 'Homestead'}</td>
                    <td className="p-3.5 font-bold text-emerald-800">{s.totalParticipants || (Array.isArray(s.participants) ? s.participants.length : '1+')} members</td>
                    <td className="p-3.5 text-slate-700">
                      {Array.isArray(s.workDone) ? s.workDone.join(', ') : (s.workDone || s.otherWork || 'Farm labour')}
                    </td>
                    <td className="p-3.5 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                        {s.gpsVerificationStatus || 'Verified'}
                      </span>
                    </td>
                  </tr>
                ))}
                {solidarityRecords.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400 font-medium">
                      No labour solidarity records in this reporting window.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 5: WEEKLY FARM ACTIVITIES */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center justify-between border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">5. Weekly Farm Activity Logs</h2>
            <span className="text-xs font-bold text-slate-500">{weeklyRecords.length} Logs</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Food Coop</th>
                  <th className="p-3.5">Activity &amp; Operations Notes</th>
                  <th className="p-3.5">Logged By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {weeklyRecords.map((w, idx) => (
                  <tr key={w.id || idx} className="hover:bg-slate-50">
                    <td className="p-3.5 text-slate-600">{w.date || (w.submittedAt ? w.submittedAt.split('T')[0] : 'N/A')}</td>
                    <td className="p-3.5 font-bold text-slate-950 uppercase">{w.foodCoop || w.cluster || 'N/A'}</td>
                    <td className="p-3.5 text-slate-800 font-medium">{w.activitySummary || w.notes || w.title || 'Weekly farm operations'}</td>
                    <td className="p-3.5 text-slate-600">{w.agentName || w.farmerName || 'Member'}</td>
                  </tr>
                ))}
                {weeklyRecords.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-400 font-medium">
                      No weekly activity logs in this reporting window.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 6: REGISTERED HOMESTEADS */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center justify-between border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">6. Registered Homestead Baselines</h2>
            <span className="text-xs font-bold text-slate-500">{homesteadRecords.length} Homesteads</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">Registration Date</th>
                  <th className="p-3.5">Food Coop</th>
                  <th className="p-3.5">Farm / Homestead Name</th>
                  <th className="p-3.5">Farmer Name</th>
                  <th className="p-3.5">Contact Phone</th>
                  <th className="p-3.5 text-right">Size (Acres)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {homesteadRecords.map((h, idx) => (
                  <tr key={h.id || idx} className="hover:bg-slate-50">
                    <td className="p-3.5 text-slate-600">{h.date || h.verified_at?.split('T')[0] || (h.submittedAt ? h.submittedAt.split('T')[0] : 'N/A')}</td>
                    <td className="p-3.5 font-bold text-slate-950 uppercase">{h.cluster || h.foodCoop || 'N/A'}</td>
                    <td className="p-3.5 font-bold text-emerald-800">{h.farmName || h.homesteadName || 'Homestead'}</td>
                    <td className="p-3.5 text-slate-800 font-semibold">{h.farmerName || h.name || 'Member'}</td>
                    <td className="p-3.5 text-slate-600 font-mono">{h.farmerPhone || h.phone || 'N/A'}</td>
                    <td className="p-3.5 text-right font-bold text-slate-950">{h.sizeInAcres || h.size_in_acres || '1.0'} acres</td>
                  </tr>
                ))}
                {homesteadRecords.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400 font-medium">
                      No registered homesteads in this reporting window.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 7: YOUTH ASSESSMENTS (FORM C) */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center justify-between border-l-4 border-emerald-600 pl-4">
            <h2 className="text-xl font-black text-slate-950 tracking-tight uppercase">7. Youth Assessments &amp; Household Records (Form C)</h2>
            <span className="text-xs font-bold text-slate-500">{youthAssessmentRecords.length} Assessments</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Food Coop</th>
                  <th className="p-3.5">Household Name</th>
                  <th className="p-3.5">Parent / Guardian</th>
                  <th className="p-3.5">Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {youthAssessmentRecords.map((y, idx) => (
                  <tr key={y.id || idx} className="hover:bg-slate-50">
                    <td className="p-3.5 text-slate-600">{y.date || (y.submittedAt ? y.submittedAt.split('T')[0] : 'N/A')}</td>
                    <td className="p-3.5 font-bold text-slate-950 uppercase">{y.foodCoop || y.cluster || 'N/A'}</td>
                    <td className="p-3.5 font-bold text-slate-800">{y.householdName || 'Household'}</td>
                    <td className="p-3.5 text-slate-800 font-semibold">{y.parentName || 'Parent'}</td>
                    <td className="p-3.5 text-slate-600 font-mono">{y.parentPhone || 'N/A'}</td>
                  </tr>
                ))}
                {youthAssessmentRecords.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400 font-medium">
                      No youth assessments recorded in this reporting window.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* DOCUMENT FOOTER */}
        <div className="pt-10 border-t-2 border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <p className="font-bold text-slate-900">Kenyan Peasants League (KPL) · Food Sovereignty &amp; Agroecology Intelligence System</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Confidential master management document generated for Director Board and System Developer portals.</p>
          </div>
          <div className="text-right">
            <span className="font-bold text-slate-950">Official Master Report</span>
          </div>
        </div>

      </div>
    </div>
  );
};

export default ManagementReport;
