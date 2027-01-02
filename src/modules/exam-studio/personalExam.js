import {settings} from './publishing.js';

export function canUseOriginal(exam,user,workspaceId){
  if(!workspaceId||!exam||exam.loanId||!user?.id||!['teacher','admin'].includes(user.role))return false;
  if(exam.ownerId===user.id)return true;
  return exam.workspaceId===workspaceId&&(!exam.ownerId||user.role==='admin');
}

// The original center keeps its existing public URL. Other centers have independent links.
export function deliveryFor(exam,workspaceId,assignments){
  if(!exam.workspaceId||exam.workspaceId===workspaceId)
    return {id:exam.id,settings:exam.settings||settings(exam)};
  const prior=assignments.find(a=>a.examId===exam.id&&a.workspaceId===workspaceId&&
    a.id!==exam.id&&a.personalDelivery&&!a.loanId);
  return {id:prior?.id,settings:prior?.deliverySettings||settings({...exam,settings:undefined})};
}

export function personalAssignment(assignment,id,config){
  return {...assignment,shareCode:id,personalDelivery:true,deliverySettings:config};
}
