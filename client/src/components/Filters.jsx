import { useState, useEffect, useRef } from "react";

const labelStyle = { fontWeight: "bold", whiteSpace: "nowrap", fontSize: "14px" };

const toList = (csv) => (csv ? csv.split(",").filter(Boolean) : []);

const DropdownPopup = ({ label, items, selectedItems, onChange, width = 170, disabled = false }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef();

  // คลิกที่อื่นเพื่อปิด dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  const allSelected = items.length > 0 && items.every((i) => selectedItems.includes(i));

  const toggleItem = (item) => {
    const updated = selectedItems.includes(item)
      ? selectedItems.filter((i) => i !== item)
      : [...selectedItems, item];
    onChange(updated);
  };

  const summary =
    selectedItems.length === 0
      ? "ทั้งหมด"
      : selectedItems.length === 1
      ? selectedItems[0]
      : `${selectedItems.length} รายการที่เลือก`;

  return (
    <div ref={dropdownRef} style={{ position: "relative", fontSize: "14px", display: "flex", flexDirection: "column", gap: "6px" }}>
      <label style={labelStyle}>{label}</label>
      <div style={{ position: "relative" }}>
        <div
          onClick={() => !disabled && setIsOpen(!isOpen)}
          title={selectedItems.join(", ")}
          style={{
            padding: "8px 12px",
            backgroundColor: disabled ? "#eee" : "#fff",
            borderRadius: "8px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
            cursor: disabled ? "not-allowed" : "pointer",
            fontSize: "14px",
            border: "1px solid #ddd",
            width: `${width}px`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{summary}</span>
          {!disabled && <span style={{ fontSize: "12px" }}>▼</span>}
        </div>

        {isOpen && (
          <div
            style={{
              position: "absolute",
              zIndex: 1000,
              top: "100%",
              left: 0,
              minWidth: "100%",
              width: "max-content",
              maxWidth: "90vw",
              backgroundColor: "#fff",
              borderRadius: "8px",
              boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
              maxHeight: "260px",
              overflowY: "auto",
              marginTop: "6px",
              padding: "8px 0",
            }}
          >
            <label style={{ fontWeight: "bold", display: "flex", alignItems: "center", padding: "0 12px" }}>
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => onChange(allSelected ? [] : [...items])}
                style={{ marginRight: "6px" }}
              />
              เลือกทั้งหมด
            </label>
            <hr style={{ margin: "6px 0 0", borderColor: "#f0f0f0" }} />
            {items.map((item) => (
              <label
                key={item}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "0 12px",
                  marginTop: "8px",
                  whiteSpace: "nowrap",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedItems.includes(item)}
                  onChange={() => toggleItem(item)}
                  style={{ marginRight: "6px" }}
                />
                {item}
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const Filters = ({
  departments = [],
  fundTypes = [],
  assetStatuses = [],
  selectedDepartment,
  setSelectedDepartment,
  selectedAssetStatus,
  setSelectedAssetStatus,
  selectedFund,
  setSelectedFund,
  selectedYear,
  handleYearChange,
  onReset,
  lockDepartment = false,
}) => {
  const [yearInput, setYearInput] = useState(selectedYear || "");

  useEffect(() => {
    setYearInput(selectedYear || "");
  }, [selectedYear]);

  const onYearInputChange = (e) => {
    setYearInput(e.target.value);
    handleYearChange(e.target.value);
  };

  return (
    <div
      style={{
        background: "#f5f5f5",
        padding: "20px",
        borderRadius: "12px",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-end",
        gap: "16px",
        flexWrap: "wrap",
        margin: "0 auto",
      }}
    >
      <DropdownPopup
        label="ภาควิชา/หน่วยงาน"
        items={departments}
        selectedItems={toList(selectedDepartment)}
        onChange={(list) => setSelectedDepartment(list.join(","))}
        width={340}
        disabled={lockDepartment}
      />

      <DropdownPopup
        label="แหล่งเงิน"
        items={fundTypes}
        selectedItems={toList(selectedFund)}
        onChange={(list) => setSelectedFund(list.join(","))}
      />

      <DropdownPopup
        label="สภาพการใช้งานครุภัณฑ์"
        items={assetStatuses}
        selectedItems={toList(selectedAssetStatus)}
        onChange={(list) => setSelectedAssetStatus(list.join(","))}
        width={150}
      />

      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <label style={labelStyle}>ปี</label>
        <input
          type="text"
          value={yearInput}
          onChange={onYearInputChange}
          placeholder="2565 หรือ 2565-2568"
          style={{
            padding: "8px",
            borderRadius: "8px",
            border: "1px solid #ccc",
            fontSize: "14px",
            color: "#2c3e50",
            width: "170px",
          }}
        />
      </div>

      <button
        onClick={onReset}
        style={{
          padding: "10px 15px",
          backgroundColor: "#ff4c4c",
          color: "#fff",
          border: "none",
          borderRadius: "8px",
          cursor: "pointer",
          fontSize: "14px",
        }}
      >
        รีเซ็ต
      </button>
    </div>
  );
};

export default Filters;
