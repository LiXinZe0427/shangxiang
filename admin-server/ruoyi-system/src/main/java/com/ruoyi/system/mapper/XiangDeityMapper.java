package com.ruoyi.system.mapper;

import java.util.List;
import org.apache.ibatis.annotations.Param;
import com.ruoyi.system.domain.XiangDeity;

/**
 * 上香角色（deities）数据层
 */
public interface XiangDeityMapper
{
    List<XiangDeity> selectXiangDeityList(XiangDeity deity);

    XiangDeity selectXiangDeityById(Long id);

    int countSlug(@Param("slug") String slug, @Param("excludeId") Long excludeId);

    int insertXiangDeity(XiangDeity deity);

    int updateXiangDeity(XiangDeity deity);

    int deleteXiangDeityByIds(Long[] ids);

    int countOfferingRefs(Long id);

    int countFortuneRefs(Long id);
}
