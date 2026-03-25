/** Public shape for GET /api/club/[clubSlug]/floorplan-request */
export type ClubFloorplanRequestDto = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  note?: string;
  createdAt: string;
};
