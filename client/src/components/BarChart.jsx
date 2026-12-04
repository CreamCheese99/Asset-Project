import { Bar } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import ChartDataLabels from "chartjs-plugin-datalabels";
import { useState, useEffect } from "react";

// ลงทะเบียนประเภทกราฟและ plugin
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ChartDataLabels
);

const BarChart = ({ graphs = [], onElementClick }) => {
  const [errorMessage, setErrorMessage] = useState("");

    // ฟังก์ชันแปลงค่าจากบาท → ล้าน
  const convertToMillion = (num) => {
    if (!num || isNaN(num)) return 0;
    return Number((num / 1_000_000).toFixed(2));
  };

  // แปลงค่าภายใน datasets ให้เป็นหน่วยล้าน
  const processedGraphs = graphs.map((graph) => {
    const convertedDatasets = graph.data.datasets.map((dataset) => ({
      ...dataset,
      data: dataset.data.map(convertToMillion)
    }));

    return {
      ...graph,
      rawData: graph.data,
      data: {
        ...graph.data,
        datasets: convertedDatasets
      }
    };
  });

  useEffect(() => {
    console.log('Graphs ที่ได้รับ:', graphs);  // ตรวจสอบข้อมูลที่ส่งเข้ามา
    const hasInvalidData = graphs.some(
      (g) => !g.data || !g.data.labels || !g.data.datasets || g.data.labels.length === 0
    );
    if (hasInvalidData) {
      setErrorMessage("ไม่สามารถดึงข้อมูลจากเซิร์ฟเวอร์หรือไม่มีข้อมูลที่ตรงกับตัวกรอง");
    } else {
      setErrorMessage("");
    }
  }, [graphs]);

  if (errorMessage) {
    return <p style={{ textAlign: "center", color: "red" }}>{errorMessage}</p>;
  }

  return (
    <div className="space-y-6">
           {processedGraphs.map((graph, index) => (
        <div
          key={index}
          style={{
            background: "#fff",
            padding: "20px",
            borderRadius: "10px",
            boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
            marginBottom: "24px",
          }}
        >
          {graph.title && (
            <h3
              style={{
                textAlign: "center",
                marginBottom: "16px",
                fontSize: "18px",
                fontWeight: "bold",
                color: "#2c3e50"
              }}
            >
              {graph.title}
            </h3>
          )}
          <div style={{ height: "400px", position: "relative" }}>
            <Bar
              data={graph.data}
              options={{
                indexAxis: graph.options?.indexAxis || "x",
                maintainAspectRatio: false,
                responsive: true,
                // คลิกที่แท่งกราฟเพื่อกรองข้อมูลตามปี/ชุดข้อมูลที่เลือก
                onClick: (event, elements, chart) => {
                  if (!onElementClick || !elements.length) return;
                  const { datasetIndex, index } = elements[0];
                  onElementClick({
                    index,
                    label: chart.data.labels[index],
                    datasetLabel: chart.data.datasets[datasetIndex]?.label,
                  });
                },
                onHover: (event, elements) => {
                  if (event?.native?.target) {
                    event.native.target.style.cursor =
                      onElementClick && elements.length ? "pointer" : "default";
                  }
                },
                plugins: {
                  datalabels: {
                    anchor: 'end',
                    align: 'top',
                    display: (ctx) => Number(ctx.dataset.data[ctx.dataIndex]) > 0,
                    formatter: (value) =>
                      Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                    font: {
                      weight: 'bold',
                      size: 12
                    },
                    color: '#000'
                  },
                  legend: {
                    position: "top",
                    labels: {
                      padding: 15,
                      usePointStyle: true,
                      pointStyle: 'rect',
                      font: {
                        size: 12
                      }
                    }
                  },
                  title: {
                    display: !!graph.options?.title,
                    text: graph.options?.title || "",
                    font: {
                      size: 16,
                      weight: 'bold'
                    },
                    padding: {
                      top: 10,
                      bottom: 20
                    }
                  },
                  tooltip: {
                    callbacks: {
                      label: function(context) {
                        const label = context.dataset.label || '';
                        const million = Number(context.raw || 0);
                        const baht = graph.rawData?.datasets?.[context.datasetIndex]?.data?.[context.dataIndex];
                        const bahtText = baht !== undefined
                          ? ` (${Number(baht).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท)`
                          : "";
                        return `${label}: ${million.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ล้านบาท${bahtText}`;
                      }
                    }
                  }
                },
                scales: {
                  x: {
                    title: {
                      display: !!graph.options?.xTitle,
                      text: graph.options?.xTitle || "",
                      font: {
                        size: 14,
                        weight: "bold",
                      },
                      padding: { top: 10, bottom: 0 }
                    },
                    ticks: {
                      maxRotation: 45,
                      minRotation: 45
                    }
                  },
                  // y: {
                  //   title: {
                  //     display: !!graph.options?.yTitle,
                  //     text: graph.options?.yTitle || "",
                  //     font: {
                  //       size: 14,
                  //       weight: "bold",
                  //     },
                  //     padding: { top: 0, bottom: 0 }
                  //   },
                  //   beginAtZero: true,
                  // },
                  
                  y: {
                    min: 0,
                    suggestedMax: 5,     // อย่างน้อย 5 ล้านบาท ขยายอัตโนมัติถ้าข้อมูลมากกว่า
                    grace: "10%",
                    ticks: {
                      callback: (value) => Number(value).toLocaleString("en-US"),
                    },
                    title: {
                      display: !!graph.options?.yTitle,
                      text: graph.options?.yTitle || "",
                      font: {
                        size: 14,
                        weight: "bold",
                      },
                      padding: { top: 0, bottom: 0 }
                    },
                    beginAtZero: true,
                  },
                },
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export default BarChart;








