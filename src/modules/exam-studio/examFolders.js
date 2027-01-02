export const defaultFolder='default_general';

export function visibleFolder(folder,user,workspaceId){
  if(!user?.id)return false;
  return folder.ownerId?folder.ownerId===user.id:
    !!workspaceId&&folder.workspaceId===workspaceId;
}

// Keep older exams accessible if their original folder no longer exists.
export function folderOf(exam,folderIds){
  return folderIds.has(exam.folderId)?exam.folderId:defaultFolder;
}

export function draftCopy(exam,user,workspaceId,folderId=defaultFolder){
  const time=new Date().toISOString();
  return {
    workspaceId,ownerId:user.id,ownerName:user.name||'Giáo viên',folderId,
    title:exam.title+' (Bản sao)',subject:exam.subject||'Tiếng Anh',
    grade:exam.grade||'',description:exam.description||'',duration:exam.duration||45,
    totalScore:exam.totalScore??10,questions:exam.questions||[],
    ...(exam.studioV2?{studioV2:exam.studioV2}:{}),
    status:'draft',isShared:false,createdAt:time,updatedAt:time
  };
}
