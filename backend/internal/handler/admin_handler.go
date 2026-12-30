package handler

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/labstack/echo/v4"
	"github.com/xuri/excelize/v2"

	"mock-ispu/internal/model"
	"mock-ispu/internal/sse"
	"mock-ispu/internal/store"
)

// AdminHandler serves the dashboard/management API under /admin/api/*.
type AdminHandler struct {
	store  *store.Store
	broker *sse.Broker
}

func NewAdminHandler(s *store.Store, b *sse.Broker) *AdminHandler {
	return &AdminHandler{store: s, broker: b}
}

func (h *AdminHandler) Overview(c echo.Context) error {
	return c.JSON(http.StatusOK, h.store.GetOverview())
}

func (h *AdminHandler) ListLogs(c echo.Context) error {
	page, _ := strconv.Atoi(c.QueryParam("page"))
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	items, total := h.store.QueryLogs(store.LogFilter{
		Endpoint: c.QueryParam("endpoint"),
		Status:   c.QueryParam("status"),
		Stasiun:  c.QueryParam("stasiun"),
		Query:    c.QueryParam("q"),
		Page:     page,
		Limit:    limit,
	})
	return c.JSON(http.StatusOK, map[string]interface{}{
		"items": items,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func (h *AdminHandler) GetLog(c echo.Context) error {
	item, ok := h.store.GetLog(c.Param("id"))
	if !ok {
		return c.JSON(http.StatusNotFound, map[string]string{"message": "Log tidak ditemukan"})
	}
	return c.JSON(http.StatusOK, item)
}

func (h *AdminHandler) ClearLogs(c echo.Context) error {
	h.store.ClearLogs()
	h.broker.Broadcast(model.SSEEvent{Type: "reset", Data: "logs"})
	return c.JSON(http.StatusOK, map[string]string{"message": "Semua log berhasil dihapus"})
}

func (h *AdminHandler) ListData(c echo.Context) error {
	page, _ := strconv.Atoi(c.QueryParam("page"))
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	items, total := h.store.QueryRecords(store.DataFilter{
		Stasiun: c.QueryParam("stasiun"),
		From:    c.QueryParam("from"),
		To:      c.QueryParam("to"),
		Query:   c.QueryParam("q"),
		Page:    page,
		Limit:   limit,
	})
	return c.JSON(http.StatusOK, map[string]interface{}{
		"items": items,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func (h *AdminHandler) ExportData(c echo.Context) error {
	format := c.QueryParam("format")
	items, _ := h.store.QueryRecords(store.DataFilter{
		Stasiun: c.QueryParam("stasiun"),
		From:    c.QueryParam("from"),
		To:      c.QueryParam("to"),
		Query:   c.QueryParam("q"),
		Page:    1,
		Limit:   5000,
	})

	if format == "xlsx" {
		return h.exportXLSX(c, items)
	}

	if format == "csv" {
		c.Response().Header().Set("Content-Type", "text/csv; charset=utf-8")
		c.Response().Header().Set("Content-Disposition", `attachment; filename="aqms_history.csv"`)
		// UTF-8 BOM + Excel separator hint so Excel (including Indonesian locale) splits columns cleanly.
		_, _ = c.Response().Writer.Write([]byte("\xEF\xBB\xBFsep=;\r\n"))
		w := csv.NewWriter(c.Response().Writer)
		w.Comma = ';'
		w.UseCRLF = true
		_ = w.Write([]string{
			"No",
			"Waktu Diterima",
			"ID Stasiun",
			"Waktu Data",
			"Duplikat",
			"PM10",
			"PM2.5",
			"SO2",
			"CO",
			"O3",
			"NO2",
			"HC",
			"Stat PM10",
			"Stat PM2.5",
			"Stat SO2",
			"Stat CO",
			"Stat O3",
			"Stat NO2",
			"Stat HC",
			"Wind Speed (m/s)",
			"Wind Dir (°)",
			"Humidity (%)",
			"Temperature (°C)",
			"Pressure (hPa)",
			"Solar Radiation",
			"Rain Intensity",
		})
		for i, r := range items {
			p := r.Payload
			dupLabel := "Tidak"
			if r.IsDuplicate {
				dupLabel = "Ya"
			}
			_ = w.Write([]string{
				strconv.Itoa(i + 1),
				r.ReceivedAt.Format("2006-01-02 15:04:05"),
				r.IDStasiun,
				r.Waktu,
				dupLabel,
				f(p.PM10), f(p.PM25), f(p.SO2), f(p.CO), f(p.O3), f(p.NO2), f(p.HC),
				strconv.Itoa(p.StatPM10), strconv.Itoa(p.StatPM25), strconv.Itoa(p.StatSO2),
				strconv.Itoa(p.StatCO), strconv.Itoa(p.StatO3), strconv.Itoa(p.StatNO2), strconv.Itoa(p.StatHC),
				f(p.WS), f(p.WD), f(p.Humidity), f(p.Temperature), f(p.Pressure), f(p.SR), f(p.RainIntensity),
			})
		}
		w.Flush()
		return nil
	}

	c.Response().Header().Set("Content-Disposition", `attachment; filename="aqms_history.json"`)
	return c.JSONPretty(http.StatusOK, items, "  ")
}

func f(v float64) string {
	return strconv.FormatFloat(v, 'f', 2, 64)
}

func (h *AdminHandler) exportXLSX(c echo.Context, items []model.AQMSRecord) error {
	wb := excelize.NewFile()
	defer func() { _ = wb.Close() }()

	sheet := "AQMS History"
	defaultSheet := wb.GetSheetName(0)
	_ = wb.SetSheetName(defaultSheet, sheet)

	headers := []string{
		"No",
		"Waktu Diterima",
		"ID Stasiun",
		"Waktu Data",
		"Duplikat",
		"PM10",
		"PM2.5",
		"SO2",
		"CO",
		"O3",
		"NO2",
		"HC",
		"Stat PM10",
		"Stat PM2.5",
		"Stat SO2",
		"Stat CO",
		"Stat O3",
		"Stat NO2",
		"Stat HC",
		"Wind Speed (m/s)",
		"Wind Dir (°)",
		"Humidity (%)",
		"Temperature (°C)",
		"Pressure (hPa)",
		"Solar Radiation",
		"Rain Intensity",
	}

	thinBorder := []excelize.Border{
		{Type: "left", Color: "CBD5E1", Style: 1},
		{Type: "right", Color: "CBD5E1", Style: 1},
		{Type: "top", Color: "CBD5E1", Style: 1},
		{Type: "bottom", Color: "CBD5E1", Style: 1},
	}

	headerStyle, _ := wb.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF", Size: 10},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"1E293B"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border:    thinBorder,
	})

	makeRowStyle := func(bg string, align string, numFmt int) int {
		s, _ := wb.NewStyle(&excelize.Style{
			Font:      &excelize.Font{Size: 10, Color: "0F172A"},
			Fill:      excelize.Fill{Type: "pattern", Color: []string{bg}, Pattern: 1},
			Alignment: &excelize.Alignment{Horizontal: align, Vertical: "center"},
			Border:    thinBorder,
			NumFmt:    numFmt,
		})
		return s
	}

	// Row styles: normal, zebra, duplicate
	styles := map[string]struct {
		center int
		left   int
		num    int
		intVal int
	}{
		"even": {
			center: makeRowStyle("FFFFFF", "center", 0),
			left:   makeRowStyle("FFFFFF", "left", 0),
			num:    makeRowStyle("FFFFFF", "right", 2), // 0.00
			intVal: makeRowStyle("FFFFFF", "center", 1), // 0
		},
		"odd": {
			center: makeRowStyle("F8FAFC", "center", 0),
			left:   makeRowStyle("F8FAFC", "left", 0),
			num:    makeRowStyle("F8FAFC", "right", 2),
			intVal: makeRowStyle("F8FAFC", "center", 1),
		},
		"dup": {
			center: makeRowStyle("FEF3C7", "center", 0),
			left:   makeRowStyle("FEF3C7", "left", 0),
			num:    makeRowStyle("FEF3C7", "right", 2),
			intVal: makeRowStyle("FEF3C7", "center", 1),
		},
	}

	// Write header row
	for colIdx, hName := range headers {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, 1)
		_ = wb.SetCellValue(sheet, cell, hName)
		_ = wb.SetCellStyle(sheet, cell, cell, headerStyle)
	}
	_ = wb.SetRowHeight(sheet, 1, 28)

	// Write data rows
	for i, r := range items {
		rowNum := i + 2
		p := r.Payload
		dupLabel := "Tidak"
		stKey := "even"
		if i%2 == 1 {
			stKey = "odd"
		}
		if r.IsDuplicate {
			dupLabel = "Ya"
			stKey = "dup"
		}
		rs := styles[stKey]

		vals := []struct {
			v     interface{}
			style int
		}{
			{i + 1, rs.intVal},
			{r.ReceivedAt.Format("2006-01-02 15:04:05"), rs.center},
			{r.IDStasiun, rs.left},
			{r.Waktu, rs.center},
			{dupLabel, rs.center},
			{p.PM10, rs.num},
			{p.PM25, rs.num},
			{p.SO2, rs.num},
			{p.CO, rs.num},
			{p.O3, rs.num},
			{p.NO2, rs.num},
			{p.HC, rs.num},
			{p.StatPM10, rs.intVal},
			{p.StatPM25, rs.intVal},
			{p.StatSO2, rs.intVal},
			{p.StatCO, rs.intVal},
			{p.StatO3, rs.intVal},
			{p.StatNO2, rs.intVal},
			{p.StatHC, rs.intVal},
			{p.WS, rs.num},
			{p.WD, rs.num},
			{p.Humidity, rs.num},
			{p.Temperature, rs.num},
			{p.Pressure, rs.num},
			{p.SR, rs.num},
			{p.RainIntensity, rs.num},
		}

		for colIdx, cellVal := range vals {
			cell, _ := excelize.CoordinatesToCellName(colIdx+1, rowNum)
			_ = wb.SetCellValue(sheet, cell, cellVal.v)
			_ = wb.SetCellStyle(sheet, cell, cell, cellVal.style)
		}
		_ = wb.SetRowHeight(sheet, rowNum, 20)
	}

	// Set clean column widths
	widths := []float64{
		6, 20, 15, 20, 10,
		10, 10, 10, 11, 10, 10, 10,
		11, 11, 10, 10, 10, 10, 10,
		17, 13, 13, 16, 15, 16, 15,
	}
	for idx, width := range widths {
		col, _ := excelize.ColumnNumberToName(idx + 1)
		_ = wb.SetColWidth(sheet, col, col, width)
	}

	// Enable auto-filter & freeze header row
	lastCol, _ := excelize.ColumnNumberToName(len(headers))
	lastRow := len(items) + 1
	if lastRow < 1 {
		lastRow = 1
	}
	_ = wb.AutoFilter(sheet, fmt.Sprintf("A1:%s%d", lastCol, lastRow), nil)
	_ = wb.SetPanes(sheet, &excelize.Panes{
		Freeze:      true,
		Split:       false,
		XSplit:      0,
		YSplit:      1,
		TopLeftCell: "A2",
		ActivePane:  "bottomLeft",
	})

	buf, err := wb.WriteToBuffer()
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"message": "Gagal membuat file XLSX"})
	}

	filename := fmt.Sprintf("aqms_history_%s.xlsx", time.Now().Format("20060102_150405"))
	c.Response().Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	c.Response().Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	return c.Blob(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
}

func (h *AdminHandler) ClearData(c echo.Context) error {
	h.store.ClearRecords()
	h.broker.Broadcast(model.SSEEvent{Type: "reset", Data: "data"})
	return c.JSON(http.StatusOK, map[string]string{"message": "Semua riwayat data berhasil dihapus"})
}

func (h *AdminHandler) ListStations(c echo.Context) error {
	return c.JSON(http.StatusOK, h.store.ListStations())
}

func (h *AdminHandler) ListTokens(c echo.Context) error {
	return c.JSON(http.StatusOK, h.store.ListTokens())
}

func (h *AdminHandler) ExpireToken(c echo.Context) error {
	tok, ok := h.store.UpdateTokenStatus(c.Param("id"), "expired")
	if !ok {
		return c.JSON(http.StatusNotFound, map[string]string{"message": "Token tidak ditemukan"})
	}
	h.broker.Broadcast(model.SSEEvent{Type: "token", Data: tok})
	return c.JSON(http.StatusOK, tok)
}

func (h *AdminHandler) RevokeToken(c echo.Context) error {
	tok, ok := h.store.UpdateTokenStatus(c.Param("id"), "revoked")
	if !ok {
		return c.JSON(http.StatusNotFound, map[string]string{"message": "Token tidak ditemukan"})
	}
	h.broker.Broadcast(model.SSEEvent{Type: "token", Data: tok})
	return c.JSON(http.StatusOK, tok)
}

func (h *AdminHandler) GetSettings(c echo.Context) error {
	return c.JSON(http.StatusOK, h.store.GetSettings())
}

func (h *AdminHandler) UpdateSettings(c echo.Context) error {
	var next model.Settings
	if err := c.Bind(&next); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"message": "Format settings tidak valid"})
	}
	saved := h.store.UpdateSettings(next)
	h.broker.Broadcast(model.SSEEvent{Type: "settings", Data: saved})
	return c.JSON(http.StatusOK, saved)
}

// Stream serves Server-Sent Events for real-time dashboard updates.
func (h *AdminHandler) Stream(c echo.Context) error {
	res := c.Response()
	res.Header().Set("Content-Type", "text/event-stream")
	res.Header().Set("Cache-Control", "no-cache")
	res.Header().Set("Connection", "keep-alive")
	res.WriteHeader(http.StatusOK)

	ch := h.broker.Subscribe()
	defer h.broker.Unsubscribe(ch)

	// Send initial heartbeat
	_, _ = fmt.Fprintf(res, "event: connected\ndata: {\"status\":\"ok\"}\n\n")
	res.Flush()

	heartbeat := time.NewTicker(20 * time.Second)
	defer heartbeat.Stop()

	ctx := c.Request().Context()
	for {
		select {
		case <-ctx.Done():
			return nil
		case msg := <-ch:
			_, _ = fmt.Fprintf(res, "data: %s\n\n", string(msg))
			res.Flush()
		case <-heartbeat.C:
			_, _ = fmt.Fprintf(res, ": ping\n\n")
			res.Flush()
		}
	}
}

// SimulateSend sends a real local HTTP request against /api/v1/auth or /api/v1/aqmdata.
type SimulateRequest struct {
	Target   string                 `json:"target"` // "auth" or "aqmdata"
	Token    string                 `json:"token"`
	Payload  map[string]interface{} `json:"payload"`
}

func (h *AdminHandler) SimulateSend(c echo.Context) error {
	var req SimulateRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"message": "Invalid simulate request"})
	}

	port := c.Request().Host
	baseURL := "http://" + port

	var endpoint string
	if req.Target == "auth" {
		endpoint = baseURL + "/api/v1/auth"
	} else {
		endpoint = baseURL + "/api/v1/aqmdata"
	}

	bodyBytes, _ := json.Marshal(req.Payload)
	httpReq, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return c.JSON(http.StatusInternalServerError, map[string]string{"message": err.Error()})
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if req.Target != "auth" && req.Token != "" {
		httpReq.Header.Set("Authorization", "Bearer "+req.Token)
	}

	client := &http.Client{Timeout: 40 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		return c.JSON(http.StatusBadGateway, map[string]string{"message": err.Error()})
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)

	var parsed interface{}
	_ = json.Unmarshal(respBody, &parsed)

	return c.JSON(http.StatusOK, map[string]interface{}{
		"http_status": resp.StatusCode,
		"response":    parsed,
	})
}
