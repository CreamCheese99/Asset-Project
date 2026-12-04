import { useState, useEffect, useMemo } from "react";
import Filters from "../components/Filters";
import BarChart from "../components/BarChart";
import PieChart from "../components/PieChart";
import API from "../API";
import {
  filterAssets,
  fundPerYear,
  departmentPerYear,
  statusSummary,
  statusByDepartmentCharts,
} from "../components/dashboardUtils";
import { isDepartmentScoped } from "../constants/options";
import { formatNumber } from "../utils/format";

const EMPTY_FILTERS = { department: "", assetStatus: "", fund: "", year: "" };

const FILTER_LABELS = {
  department: "ภาควิชา/หน่วยงาน",
  fund: "แหล่งเงิน",
  assetStatus: "สภาพการใช้งานครุภัณฑ์",
  year: "ปี",
};

const Home = () => {
  const staff = isDepartmentScoped();
  const userDepartmentId = localStorage.getItem("departmentId");

  const [rawData, setRawData] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [activeTab, setActiveTab] = useState("tab1");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setErrorMessage("");
      try {
        const res = await API.get("/getData");
        setRawData(res.data || null);
      } catch (err) {
        console.error("เกิดข้อผิดพลาดในการดึงข้อมูล:", err);
        setErrorMessage(`ไม่สามารถดึงข้อมูลได้จากเซิร์ฟเวอร์: ${err.message}`);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // ข้อมูลตั้งต้น: เจ้าหน้าที่ภาควิชาเห็นเฉพาะภาควิชาของตนเอง
  const baseAssets = useMemo(() => {
    const assets = rawData?.assets || [];
    return staff
      ? assets.filter((a) => String(a.department_id) === String(userDepartmentId))
      : assets;
  }, [rawData, staff, userDepartmentId]);

  const options = useMemo(() => {
    const allDepartments = rawData?.departmentList || [];
    const departments = staff
      ? allDepartments
          .filter((d) => String(d.department_id) === String(userDepartmentId))
          .map((d) => d.department_name)
      : rawData?.departments || [];
    return {
      departments,
      fundTypes: rawData?.fundTypes || [],
      assetStatuses: rawData?.assetStatuses || [],
    };
  }, [rawData, staff, userDepartmentId]);

  const filteredAssets = useMemo(
    () => filterAssets(baseAssets, filters),
    [baseAssets, filters]
  );

  const charts = useMemo(() => ({
    fund: fundPerYear(filteredAssets, options.fundTypes),
    department: departmentPerYear(filteredAssets, rawData?.departments || []),
    status: statusSummary(filteredAssets, options.assetStatuses),
    statusByDept: statusByDepartmentCharts(
      filteredAssets,
      options.assetStatuses,
      rawData?.departments || []
    ),
  }), [filteredAssets, options, rawData]);

  const handleFilterChange = (key, value) => {
    if (key === "department" && staff) return; // ภาควิชาถูกล็อก
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  // คลิกที่กราฟ -> กรองข้อมูลตามส่วนที่เลือก
  const applyChartFilter = (changes) => {
    setFilters((prev) => {
      const next = { ...prev };
      Object.entries(changes).forEach(([key, value]) => {
        if (value === undefined || value === null) return;
        if (key === "department" && staff) return;
        next[key] = String(value);
      });
      return next;
    });
  };

  const activeFilters = Object.entries(filters).filter(
    ([key, value]) => value && !(key === "department" && staff)
  );

  const renderLoadingState = () => <p style={{ textAlign: "center" }}>กำลังโหลดข้อมูล...</p>;
  const renderErrorState = () => <p style={{ textAlign: "center", color: "red" }}>{errorMessage}</p>;

  const renderTab1Content = () => {
    if (loading) return renderLoadingState();
    if (errorMessage) return renderErrorState();

    return (
      <div className="tab-content">
        {charts.fund.datasets.length ? (
          <div className="chart-container">
            <BarChart
              graphs={[{
                title: "จำนวนเงินตามแหล่งเงิน แยกตามปีงบประมาณ",
                data: charts.fund,
                options: { xTitle: "ปีงบประมาณ", yTitle: "จำนวนงบประมาณ (ล้านบาท)" },
              }]}
              onElementClick={({ label, datasetLabel }) =>
                applyChartFilter({ year: label, fund: datasetLabel })
              }
            />
          </div>
        ) : (
          <p style={{ textAlign: "center" }}>ไม่มีข้อมูลกราฟแท่งที่ตรงกับตัวกรอง</p>
        )}

        {charts.department.datasets.length ? (
          <div className="chart-container">
            <BarChart
              graphs={[{
                title: "จำนวนเงินของแต่ละภาควิชา/หน่วยงาน แยกตามปีงบประมาณ",
                data: charts.department,
                options: { xTitle: "ปี", yTitle: "จำนวนงบประมาณ (ล้านบาท)" },
              }]}
              onElementClick={({ label, datasetLabel }) =>
                applyChartFilter({ year: label, department: datasetLabel })
              }
            />
          </div>
        ) : (
          <p style={{ textAlign: "center" }}>ไม่มีข้อมูลกราฟแท่งเปรียบเทียบแหล่งเงินที่ตรงกับตัวกรอง</p>
        )}

        <div className="chart-container">
          <h3 style={styles.chartTitle}>รวมสถานะในระบบ</h3>
          {charts.status.labels.length ? (
            <div style={{ maxWidth: "500px", margin: "0 auto" }}>
              <PieChart
                data={charts.status}
                title="สัดส่วนสถานะครุภัณฑ์ทั้งหมด"
                isStatusSummary={true}
                onSliceClick={(status) => applyChartFilter({ assetStatus: status })}
              />
            </div>
          ) : (
            <p style={{ textAlign: "center" }}>ไม่มีข้อมูลกราฟวงกลมที่ตรงกับตัวกรอง</p>
          )}
        </div>
      </div>
    );
  };

  const renderTab2Content = () => {
    if (loading) return renderLoadingState();
    if (errorMessage) return renderErrorState();

    return (
      <div className="tab-content">
        <h2 style={styles.tabTitle}>สภาพการใช้งานครุภัณฑ์</h2>
        <div style={styles.pieChartGrid}>
          {charts.statusByDept.length > 0 ? (
            charts.statusByDept.map((chart) => (
              <div key={chart.title} style={styles.pieChartContainer}>
                <h3
                  style={{ ...styles.pieChartTitle, cursor: "pointer" }}
                  onClick={() => applyChartFilter({ assetStatus: chart.title })}
                >
                  {chart.title} ({formatNumber(chart.totalValue)} รายการ)
                </h3>
                <PieChart
                  data={chart.data}
                  title={chart.title}
                  onSliceClick={(dept) =>
                    applyChartFilter({ assetStatus: chart.title, department: dept })
                  }
                />
              </div>
            ))
          ) : (
            <p style={{ textAlign: "center" }}>ไม่มีข้อมูลกราฟวงกลมที่ตรงกับตัวกรอง</p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={styles.container}>
      {/* ตัวกรอง */}
      <div style={styles.filterSection}>
        <Filters
          departments={options.departments}
          fundTypes={options.fundTypes}
          assetStatuses={options.assetStatuses}
          lockDepartment={staff}
          selectedDepartment={staff ? options.departments.join(",") : filters.department}
          setSelectedDepartment={(val) => handleFilterChange("department", val)}
          selectedAssetStatus={filters.assetStatus}
          setSelectedAssetStatus={(val) => handleFilterChange("assetStatus", val)}
          selectedFund={filters.fund}
          setSelectedFund={(val) => handleFilterChange("fund", val)}
          selectedYear={filters.year}
          handleYearChange={(val) => handleFilterChange("year", val)}
          onReset={() => setFilters(EMPTY_FILTERS)}
        />

        <div style={styles.activeFilterBar}>
          {activeFilters.length > 0 ? (
            <>
              <span style={{ fontWeight: "bold" }}>กำลังกรอง:</span>
              {activeFilters.map(([key, value]) => (
                <span key={key} style={styles.filterChip}>
                  {FILTER_LABELS[key]}: {value.split(",").join(", ")}
                  <button
                    style={styles.chipClose}
                    onClick={() => handleFilterChange(key, "")}
                    aria-label={`ล้างตัวกรอง ${FILTER_LABELS[key]}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </>
          ) : (
            <span style={{ color: "#666" }}>
              คลิกที่แท่งกราฟหรือส่วนของกราฟวงกลม เพื่อกรองข้อมูลเฉพาะส่วนนั้น
            </span>
          )}
        </div>
      </div>

      {/* สรุปจำนวนครุภัณฑ์ */}
      <div style={styles.totalAssetsBox}>
        <h3 style={styles.totalAssetsText}>
          {activeFilters.length > 0 ? "จำนวนครุภัณฑ์ตามตัวกรอง" : "จำนวนครุภัณฑ์ทั้งหมดในระบบ"}:{" "}
          {formatNumber(filteredAssets.length)}
        </h3>
      </div>

      {/* Tab Navigation */}
      <div style={styles.tabNavigation}>
        <button
          style={activeTab === "tab1" ? styles.activeTab : styles.inactiveTab}
          onClick={() => setActiveTab("tab1")}
        >
          ภาพรวม
        </button>
        <button
          style={activeTab === "tab2" ? styles.activeTab : styles.inactiveTab}
          onClick={() => setActiveTab("tab2")}
        >
          สภาพการใช้งานครุภัณฑ์
        </button>
      </div>

      {/* Tab Content */}
      <div style={styles.chartGrid}>
        {activeTab === "tab1" ? renderTab1Content() : renderTab2Content()}
      </div>
    </div>
  );
};

const styles = {
  activeFilterBar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
    marginTop: "14px",
    fontSize: "14px",
  },
  filterChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    backgroundColor: "#dff0ff",
    color: "#1f618d",
    borderRadius: "999px",
    padding: "4px 6px 4px 12px",
  },
  chipClose: {
    border: "none",
    background: "#1f618d",
    color: "#fff",
    borderRadius: "999px",
    width: "20px",
    height: "20px",
    lineHeight: "18px",
    cursor: "pointer",
  },
  container: {
    padding: "0 30px 30px", // ไม่เว้นด้านบนเพิ่ม (Layout เว้นให้แล้ว)
    maxWidth: "1280px",
    margin: "0 auto",
    fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
    color: "#2c3e50"
  },
  filterSection: {
    marginBottom: "30px",
    backgroundColor: "#f9f9f9",
    padding: "20px",
    borderRadius: "12px",
    boxShadow: "0 4px 10px rgba(0,0,0,0.05)"
  },
  totalAssetsBox: {
    textAlign: "center",
    marginBottom: "20px",
    backgroundColor: "#dff0ff",
    padding: "16px",
    borderRadius: "12px",
    boxShadow: "0 2px 6px rgba(0,0,0,0.1)"
  },
  totalAssetsText: {
    margin: 0,
    fontSize: "20px",
    fontWeight: "bold",
    color: "#1f618d"
  },
  tabNavigation: {
    display: "flex",
    justifyContent: "center",
    gap: "10px",
    marginBottom: "20px"
  },
  activeTab: {
    backgroundColor: "#3498db",
    color: "white",
    padding: "10px 20px",
    borderRadius: "8px 8px 0 0",
    border: "none",
    borderBottom: "4px solid #2980b9",
    fontWeight: "bold",
    cursor: "pointer"
  },
  inactiveTab: {
    backgroundColor: "#f1f1f1",
    color: "#555",
    padding: "10px 20px",
    borderRadius: "8px 8px 0 0",
    border: "none",
    borderBottom: "4px solid #ddd",
    cursor: "pointer"
  },
  chartGrid: {
    backgroundColor: "#f9f9f9",
    padding: "20px",
    borderRadius: "12px",
    boxShadow: "0 4px 10px rgba(0,0,0,0.05)"
  },
  chartTitle: {
    textAlign: "center",
    fontSize: "20px",
    color: "#2c3e50",
    fontWeight: "bold",
    marginBottom: "15px"
  },
  tabTitle: {
    textAlign: "center",
    fontSize: "24px",
    color: "#2c3e50",
    fontWeight: "bold",
    margin: "0 0 30px 0",
    padding: "10px",
    backgroundColor: "#e8f5e9",
    borderRadius: "8px"
  },
  pieChartGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
    gap: "20px",
    marginTop: "20px"
  },
  pieChartContainer: {
    backgroundColor: "white",
    borderRadius: "10px",
    padding: "15px",
    boxShadow: "0 2px 5px rgba(0,0,0,0.1)"
  },
  pieChartTitle: {
    textAlign: "center",
    fontSize: "18px",
    color: "#2c3e50",
    fontWeight: "bold", 
    marginBottom: "10px"
  }
};

export default Home;