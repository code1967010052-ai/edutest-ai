                                <div className="text-xs text-slate-600">
                                  Tự động: {eduScoreText(sub.autoScore)} · Tự luận: {sub.finalScore == null ? 'Chưa có kết quả' : eduScoreText(sub.essayScore)}
                                </div>
                              </>
                            ) : (
                              <div className="text-xs font-semibold text-amber-700">{assignment?.showScoreMode === 'none' ? 'Giáo viên chưa cho xem điểm' : 'Điểm chưa được công bố'}</div>
                            )}
                          </div>
                        </div>
                        {canViewAnswers ? (
                          <div>
                            <button type="button" onClick={() => setOpenStudentReviewId(opened ? '' : sub.id)}
                              className="px-3 py-2 bg-violet-100 text-violet-800 border border-violet-200 rounded-lg text-xs font-bold">
                              {opened ? 'Ẩn đáp án và lời giải' : 'Xem đáp án đúng/sai và lời giải'}
                            </button>
                            {opened && (exam ? (
                              <div className="mt-3"><EduReleasedAnswerDetails exam={exam} answers={sub.answers || {}} answerImages={sub.answerImages || {}} evaluateSubmission={evaluateSubmission} /></div>
                            ) : <div className="text-xs text-amber-800 mt-2">Chưa tìm thấy đề gốc để hiển thị chi tiết.</div>)}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500">
                            {assignment?.showAnswerMode === 'after_all'
                              ? 'Đáp án đúng/sai và lời giải sẽ mở khi tất cả học sinh được giao nộp bài.'
                              : 'Giáo viên chưa cho phép xem đáp án đúng/sai và lời giải.'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {/* V23 – Chi tiết bài làm từ bảng thống kê: kiểm tra bài nộp và chấm tay tự luận. */}
          {gradingSubmission && currentUser.role !== 'student' && (
            <div className="fixed inset-0 z-[100] bg-slate-950/60 p-3 sm:p-6 flex items-center justify-center" onMouseDown={e => { if (e.target === e.currentTarget && !gradingSaving) setGradingSubmission(null); }}>
              <div role="dialog" aria-modal="true" aria-label="Xem bài làm và chấm điểm" className="bg-white w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-200 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-lg font-extrabold text-slate-900">Chi tiết bài làm & Chấm điểm</h2>
                    <div className="text-sm text-slate-600">{gradingSubmission.studentName} · {gradingSubmission.studentCode} · {gradingSubmission.examTitle}</div>
                    <div className="text-xs text-blue-700">Điểm tự động: {gradingSubmission.autoScore ?? 0} · Trạng thái: {gradingSubmission.status === 'graded' ? 'Đã chấm' : 'Chờ giáo viên chấm'}</div>
                  </div>
                  <button type="button" aria-label="Đóng chi tiết bài làm" disabled={gradingSaving} onClick={() => setGradingSubmission(null)} className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
                </div>
                <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                  {gradingQs.length === 0 && <p className="p-3 rounded-xl bg-amber-50 text-amber-900 text-sm">Không tìm thấy đề gốc tương ứng. Chưa thể hiển thị từng câu để chấm. Vui lòng kiểm tra kho đề.</p>}
                  {gradingQs.map((q, i) => {
                    const value = gradingSubmission.answers?.[q.id];
                    const answerImg = gradingSubmission.answerImages?.[q.id];
                    const result = evaluateSubmission([q], gradingSubmission.answers || {}).details[0];
                    const studentText = q.type === 'true_false'
                      ? (q.statements || []).map((st, n) => `${n + 1}. ${tfAnswerLabel(value?.[st.id], isEnglishExam(gradingExam?.subject))}`).join(' · ')
                      : q.type === 'mcq'
                      ? (value === undefined || value === '' ? '(Chưa trả lời)' : `${String.fromCharCode(65 + Number(value))}. ${q.options?.[Number(value)] || ''}`)
                      : q.type === 'error_correction' ? `${value?.choice || ''} → ${value?.fix || ''}`
                      : (typeof value === 'string' ? value : '');
                    return (
                      <div key={q.id} className="border border-slate-200 rounded-xl p-3 sm:p-4 space-y-3">
                        <div className="flex justify-between items-center gap-2 text-sm">
                          <strong className="text-blue-800">Câu {q.questionRef || i + 1} · {QUESTION_TYPE_LABELS[q.type] || q.type}</strong>
                          <span className="text-slate-500">Tối đa {q.points || 0} điểm</span>
                        </div>
                        {q.groupStem && <div className="text-xs p-2 bg-blue-50 rounded-lg whitespace-pre-wrap">{q.groupStem}</div>}
                        {q.passage && <div className="text-xs p-2 bg-slate-50 rounded-lg whitespace-pre-wrap">{q.passage}</div>}
                        {q.prompt && <div className="text-sm whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: q.prompt }} />}
                        {q.imageUrl && <img src={q.imageUrl} alt={`Đề câu ${i + 1}`} className="max-w-full max-h-96 object-contain rounded-lg border" />}
                        <div className="rounded-lg bg-slate-50 p-3 space-y-2 text-sm">
                          <div><strong>Bài làm:</strong> <span className="whitespace-pre-wrap">{studentText || (answerImg ? 'Có ảnh bài làm' : '(Bỏ trống)')}</span></div>
                          {answerImg && <img src={answerImg} alt={`Bài làm bằng ảnh câu ${i + 1}`} className="max-w-full max-h-[500px] object-contain rounded-lg border" />}
                          {q.type !== 'essay' && (
                            <div className="text-xs font-semibold text-blue-800">Chấm tự động: {result?.earned ?? 0}/{q.points || 0} điểm</div>
                          )}
                          {q.answer && <div className="text-xs text-emerald-800"><strong>Đáp án mẫu:</strong> {String(q.answer)}</div>}
                        </div>
                        {q.type === 'essay' && (
                          <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">
                            Điểm giáo viên chấm:
                            <input type="number" min="0" max={Number(q.points || 0)} step="0.01"
                              value={manualEssayScores[q.id] ?? ''}
                              onChange={e => setManualEssayScores(prev => ({ ...prev, [q.id]: e.target.value }))}
                              placeholder="0"
                              className="w-28 px-3 py-2 border border-blue-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-200" />
                            <span className="text-xs text-slate-500">/ {q.points || 0} điểm</span>
                          </label>
                        )}
                      </div>
                    );
                  })}
                  <label className="block text-sm font-semibold text-slate-800 space-y-2">
                    <span>Nhận xét của giáo viên</span>
                    <textarea rows={3} value={teacherComment} onChange={e => setTeacherComment(e.target.value)}
                      placeholder="Nhận xét về bài làm của học sinh..." className="w-full border border-slate-300 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-blue-200" />
                  </label>
                  <div className="p-3 rounded-xl bg-blue-50 text-xs text-blue-900">Chấm tự luận thủ công. AI chấm theo band IELTS Writing/Speaking chưa được tích hợp; giáo viên xác nhận điểm chính thức.</div>
                  {gradingError && <div role="alert" className="p-3 rounded-xl bg-red-50 text-sm text-red-700">{gradingError}</div>}
                </div>
                <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
                  <button type="button" disabled={gradingSaving} onClick={() => setGradingSubmission(null)} className="px-4 py-2 border border-slate-300 rounded-xl text-sm font-semibold">Đóng</button>
                  <button type="button" disabled={gradingSaving || gradingQs.length === 0} onClick={() => handleSaveManualGrading()}
                    className="px-4 py-2 bg-blue-600 disabled:opacity-50 hover:bg-blue-700 text-white rounded-xl text-sm font-bold">{gradingSaving ? 'Đang lưu...' : 'Lưu điểm & Nhận xét'}</button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
